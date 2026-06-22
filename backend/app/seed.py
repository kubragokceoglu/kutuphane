import os
import time
import zipfile
import requests
import pandas as pd
from sqlalchemy.orm import Session
from .database import engine, SessionLocal, Base
from .models import Book, User
from .auth import get_password_hash

# Path configuration using relative dirs
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
ZIP_URL = "https://cdn.freecodecamp.org/project-data/books/book-crossings.zip"
ZIP_PATH = os.path.join(DATA_DIR, "book-crossings.zip")
CSV_NAME = "BX-Books.csv"
CSV_PATH = os.path.join(DATA_DIR, CSV_NAME)

def download_dataset():
    if not os.path.exists(DATA_DIR):
        os.makedirs(DATA_DIR)
        
    if not os.path.exists(ZIP_PATH):
        print("Downloading Book-Crossing dataset...")
        response = requests.get(ZIP_URL, stream=True)
        response.raise_for_status()
        with open(ZIP_PATH, 'wb') as f:
            for chunk in response.iter_content(chunk_size=8192):
                f.write(chunk)
        print("Download complete.")
        
    if not os.path.exists(CSV_PATH):
        print("Extracting BX-Books.csv...")
        with zipfile.ZipFile(ZIP_PATH, 'r') as zip_ref:
            zip_ref.extract(CSV_NAME, DATA_DIR)
        print("Extraction complete.")

def seed_db():
    print("Waiting for database to be ready...")
    retries = 15
    while retries > 0:
        try:
            # try to connect
            connection = engine.connect()
            connection.close()
            print("Database connection successful!")
            break
        except Exception as e:
            print(f"Database not ready yet ({e}). Retrying in 3 seconds... ({retries} retries left)")
            time.sleep(3)
            retries -= 1
            
    if retries == 0:
        print("Could not connect to database. Exiting seed script.")
        return

    # Make sure tables are created
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    
    # 1. Seed Users if they don't exist
    print("Checking default users...")
    default_users = [
        {"username": "admin", "email": "admin@kutuphane.com", "role": "admin", "password": "admin123"},
        {"username": "kutuphaneci", "email": "kutuphaneci@kutuphane.com", "role": "librarian", "password": "lib123"},
        {"username": "ogrenci", "email": "ogrenci@kutuphane.com", "role": "student", "password": "student123"}
    ]
    for u_data in default_users:
        user_exists = db.query(User).filter(User.username == u_data["username"]).first()
        if not user_exists:
            new_user = User(
                username=u_data["username"],
                email=u_data["email"],
                role=u_data["role"],
                hashed_password=get_password_hash(u_data["password"])
            )
            db.add(new_user)
            print(f"Created default user: {u_data['username']}")
    db.commit()

    # 2. Seed Books
    book_count = db.query(Book).count()
    if book_count > 0:
        print(f"Database already contains {book_count} books. Seeding skipped.")
        db.close()
        return

    print("Loading books from CSV dataset...")
    # Read books csv
    try:
        # The columns are: ISBN;Book-Title;Book-Author;Year-Of-Publication;Publisher;Image-URL-S;Image-URL-M;Image-URL-L
        # Sometimes there are parsing errors due to quotes, we use on_bad_lines='skip'
        df = pd.read_csv(
            CSV_PATH,
            sep=';',
            encoding='latin-1',
            on_bad_lines='skip',
            dtype={'ISBN': str, 'Book-Title': str, 'Book-Author': str, 'Year-Of-Publication': str, 'Publisher': str}
        )
        print(f"Total rows read: {len(df)}")
        
        # Clean data
        df = df.dropna(subset=['ISBN', 'Book-Title', 'Book-Author', 'Publisher'])
        df['Year-Of-Publication'] = pd.to_numeric(df['Year-Of-Publication'], errors='coerce').fillna(2000).astype(int)
        
        # Select first 5000 books for seeding
        df_seed = df.head(5000)
        
        print("Inserting books to database...")
        books_to_add = []
        seen_isbns = set()
        
        for _, row in df_seed.iterrows():
            isbn_str = str(row['ISBN']).strip()
            # Skip duplicates in CSV if any
            if isbn_str in seen_isbns:
                continue
            seen_isbns.add(isbn_str)
            
            title_str = str(row['Book-Title'])[:255]
            author_str = str(row['Book-Author'])[:255]
            publisher_str = str(row['Publisher'])[:255]
            year_int = int(row['Year-Of-Publication'])
            
            book = Book(
                isbn=isbn_str,
                title=title_str,
                author=author_str,
                publisher=publisher_str,
                year=year_int,
                image_url_s=str(row['Image-URL-S']) if 'Image-URL-S' in row else None,
                image_url_m=str(row['Image-URL-M']) if 'Image-URL-M' in row else None,
                image_url_l=str(row['Image-URL-L']) if 'Image-URL-L' in row else None,
                quantity=3,
                available_quantity=3
            )
            books_to_add.append(book)
            
            # Batch inserts
            if len(books_to_add) >= 500:
                db.bulk_save_objects(books_to_add)
                db.commit()
                books_to_add = []
                
        if books_to_add:
            db.bulk_save_objects(books_to_add)
            db.commit()
            
        print("Successfully seeded database with books.")
    except Exception as e:
        print(f"Error seeding database: {e}")
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    download_dataset()
    seed_db()
