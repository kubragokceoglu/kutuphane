from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from datetime import datetime

# --- Token Schemas ---
class Token(BaseModel):
    access_token: str
    token_type: str
    username: str
    role: str
    user_id: int

class TokenData(BaseModel):
    username: Optional[str] = None
    role: Optional[str] = None
    user_id: Optional[int] = None

# --- User Schemas ---
class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    email: EmailStr
    password: str = Field(..., min_length=6)
    role: str = Field(..., pattern="^(admin|librarian|student)$")

class UserLogin(BaseModel):
    username: str
    password: str

class UserResponse(BaseModel):
    id: int
    username: str
    email: EmailStr
    role: str
    created_at: datetime

    class Config:
        from_attributes = True

# --- Book Schemas ---
class BookCreate(BaseModel):
    isbn: str = Field(..., min_length=1, max_length=20)
    title: str = Field(..., min_length=1)
    author: str = Field(..., min_length=1)
    publisher: str = Field(..., min_length=1)
    year: int = Field(..., ge=0)
    quantity: Optional[int] = 3
    image_url_s: Optional[str] = None
    image_url_m: Optional[str] = None
    image_url_l: Optional[str] = None

class BookUpdate(BaseModel):
    title: Optional[str] = None
    author: Optional[str] = None
    publisher: Optional[str] = None
    year: Optional[int] = None
    quantity: Optional[int] = None
    image_url_s: Optional[str] = None
    image_url_m: Optional[str] = None
    image_url_l: Optional[str] = None

class BookResponse(BaseModel):
    isbn: str
    title: str
    author: str
    publisher: str
    year: int
    quantity: int
    available_quantity: int
    image_url_s: Optional[str] = None
    image_url_m: Optional[str] = None
    image_url_l: Optional[str] = None

    class Config:
        from_attributes = True

# --- Borrow Transaction Schemas ---
class BorrowCreate(BaseModel):
    isbn: str
    user_id: Optional[int] = None  # Students can omit, Admins/Librarians can specify

class BorrowResponse(BaseModel):
    transaction_id: int
    user_id: int
    isbn: str
    borrow_date: datetime
    due_date: datetime
    return_date: Optional[datetime] = None
    status: str
    book_title: Optional[str] = None
    username: Optional[str] = None

    class Config:
        from_attributes = True

# --- Reservation Schemas ---
class ReservationCreate(BaseModel):
    isbn: str

class ReservationResponse(BaseModel):
    reservation_id: int
    user_id: int
    isbn: str
    reservation_date: datetime
    status: str
    book_title: Optional[str] = None
    username: Optional[str] = None

    class Config:
        from_attributes = True

# --- Reports Schemas ---
class PopularBookReport(BaseModel):
    isbn: str
    title: str
    author: str
    borrow_count: int

class ActiveUserReport(BaseModel):
    user_id: int
    username: str
    email: str
    borrow_count: int

class OverdueBookReport(BaseModel):
    transaction_id: int
    username: str
    email: str
    isbn: str
    title: str
    borrow_date: datetime
    due_date: datetime
    days_overdue: int

class MonthlyStatsReport(BaseModel):
    month: str
    borrow_count: int
