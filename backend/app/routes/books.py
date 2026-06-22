from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import List, Optional
from ..database import get_db
from .. import models, schemas, auth

router = APIRouter(prefix="/books", tags=["Books"])

@router.get("", response_model=List[schemas.BookResponse])
def get_books(
    search: Optional[str] = Query(None, description="Search by title, author, publisher or ISBN"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db)
):
    query = db.query(models.Book)
    if search:
        search_filter = f"%{search}%"
        query = query.filter(
            or_(
                models.Book.title.ilike(search_filter),
                models.Book.author.ilike(search_filter),
                models.Book.publisher.ilike(search_filter),
                models.Book.isbn.ilike(search_filter)
            )
        )
    return query.offset(skip).limit(limit).all()

@router.get("/{isbn}", response_model=schemas.BookResponse)
def get_book(isbn: str, db: Session = Depends(get_db)):
    book = db.query(models.Book).filter(models.Book.isbn == isbn).first()
    if not book:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kitap bulunamadı."
        )
    return book

@router.post("", response_model=schemas.BookResponse, status_code=status.HTTP_201_CREATED)
def create_book(
    book_data: schemas.BookCreate,
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    db_book = db.query(models.Book).filter(models.Book.isbn == book_data.isbn).first()
    if db_book:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu ISBN numarasına sahip bir kitap zaten mevcut."
        )
    
    new_book = models.Book(
        isbn=book_data.isbn,
        title=book_data.title,
        author=book_data.author,
        publisher=book_data.publisher,
        year=book_data.year,
        quantity=book_data.quantity,
        available_quantity=book_data.quantity,
        image_url_s=book_data.image_url_s,
        image_url_m=book_data.image_url_m,
        image_url_l=book_data.image_url_l
    )
    db.add(new_book)
    db.commit()
    db.refresh(new_book)
    return new_book

@router.put("/{isbn}", response_model=schemas.BookResponse)
def update_book(
    isbn: str,
    book_data: schemas.BookUpdate,
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    book = db.query(models.Book).filter(models.Book.isbn == isbn).first()
    if not book:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kitap bulunamadı."
        )
    
    # Update fields if provided
    update_data = book_data.model_dump(exclude_unset=True)
    
    # Handle quantity update
    if "quantity" in update_data and update_data["quantity"] is not None:
        diff = update_data["quantity"] - book.quantity
        if book.available_quantity + diff < 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mevcut stok sayısı (available_quantity) sıfırın altına düşemez. Ödünç verilmiş kitapları kontrol edin."
            )
        book.available_quantity += diff
        book.quantity = update_data["quantity"]
        del update_data["quantity"]
    elif "quantity" in update_data:
        del update_data["quantity"]
        
    for key, value in update_data.items():
        setattr(book, key, value)
        
    db.commit()
    db.refresh(book)
    return book

@router.delete("/{isbn}", status_code=status.HTTP_204_NO_CONTENT)
def delete_book(
    isbn: str,
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    book = db.query(models.Book).filter(models.Book.isbn == isbn).first()
    if not book:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kitap bulunamadı."
        )
        
    # Check if there are active borrow transactions
    active_borrows = db.query(models.BorrowTransaction).filter(
        models.BorrowTransaction.isbn == isbn,
        models.BorrowTransaction.status == "borrowed"
    ).first()
    if active_borrows:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kitap şu anda bir kullanıcıda ödünç olarak bulunuyor. Kitap silinemez."
        )
        
    db.delete(book)
    db.commit()
    return None
