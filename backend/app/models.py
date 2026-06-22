from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship
import datetime
from .database import Base

class User(Base):
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, nullable=False)  # admin, librarian, student
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    
    borrows = relationship("BorrowTransaction", back_populates="user", cascade="all, delete-orphan")
    reservations = relationship("Reservation", back_populates="user", cascade="all, delete-orphan")

class Book(Base):
    __tablename__ = "books"
    
    isbn = Column(String, primary_key=True, index=True)
    title = Column(String, index=True, nullable=False)
    author = Column(String, index=True, nullable=False)
    publisher = Column(String, nullable=False)
    year = Column(Integer, nullable=False)
    image_url_s = Column(String, nullable=True)
    image_url_m = Column(String, nullable=True)
    image_url_l = Column(String, nullable=True)
    quantity = Column(Integer, default=3)
    available_quantity = Column(Integer, default=3)
    
    borrows = relationship("BorrowTransaction", back_populates="book", cascade="all, delete-orphan")
    reservations = relationship("Reservation", back_populates="book", cascade="all, delete-orphan")

class BorrowTransaction(Base):
    __tablename__ = "borrow_transactions"
    
    transaction_id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    isbn = Column(String, ForeignKey("books.isbn", ondelete="CASCADE"), nullable=False)
    borrow_date = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    due_date = Column(DateTime, nullable=False)
    return_date = Column(DateTime, nullable=True)
    status = Column(String, default="borrowed", nullable=False)  # borrowed, returned, overdue
    
    user = relationship("User", back_populates="borrows")
    book = relationship("Book", back_populates="borrows")

class Reservation(Base):
    __tablename__ = "reservations"
    
    reservation_id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    isbn = Column(String, ForeignKey("books.isbn", ondelete="CASCADE"), nullable=False)
    reservation_date = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    status = Column(String, default="pending", nullable=False)  # pending, fulfilled, cancelled
    
    user = relationship("User", back_populates="reservations")
    book = relationship("Book", back_populates="reservations")
