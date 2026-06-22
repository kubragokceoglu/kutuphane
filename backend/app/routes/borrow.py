from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from typing import List, Optional
from ..database import get_db
from .. import models, schemas, auth

router = APIRouter(prefix="/borrow", tags=["Borrow Transactions"])

@router.post("", response_model=schemas.BorrowResponse, status_code=status.HTTP_201_CREATED)
def borrow_book(
    borrow_data: schemas.BorrowCreate,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    # Resolve user_id
    target_user_id = current_user.id
    if borrow_data.user_id:
        if current_user.role not in ["admin", "librarian"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Sadece yönetici veya kütüphaneciler başkası adına kitap ödünç alabilir."
            )
        # Check if the target user exists
        target_user = db.query(models.User).filter(models.User.id == borrow_data.user_id).first()
        if not target_user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Hedef kullanıcı bulunamadı."
            )
        target_user_id = target_user.id
    else:
        target_user = current_user

    # Fetch the book
    book = db.query(models.Book).filter(models.Book.isbn == borrow_data.isbn).first()
    if not book:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kitap bulunamadı."
        )

    # Check if the user already has this book borrowed
    existing_borrow = db.query(models.BorrowTransaction).filter(
        models.BorrowTransaction.user_id == target_user_id,
        models.BorrowTransaction.isbn == borrow_data.isbn,
        models.BorrowTransaction.status == "borrowed"
    ).first()
    
    if existing_borrow:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kitabı zaten ödünç almışsınız ve henüz iade etmemişsiniz."
        )

    # Check availability
    if book.available_quantity <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kitap şu an kütüphanede mevcut değil. Rezervasyon yapabilirsiniz."
        )

    # All checks passed, perform borrow
    book.available_quantity -= 1
    
    # Calculate dates: 14 days borrowing period
    borrow_date = datetime.utcnow()
    due_date = borrow_date + timedelta(days=14)
    
    new_transaction = models.BorrowTransaction(
        user_id=target_user_id,
        isbn=book.isbn,
        borrow_date=borrow_date,
        due_date=due_date,
        status="borrowed"
    )
    db.add(new_transaction)
    
    # If there was a pending reservation for this user and book, mark it as fulfilled
    reservation = db.query(models.Reservation).filter(
        models.Reservation.user_id == target_user_id,
        models.Reservation.isbn == book.isbn,
        models.Reservation.status == "pending"
    ).first()
    if reservation:
        reservation.status = "fulfilled"
        
    db.commit()
    db.refresh(new_transaction)
    
    # Populate extra fields for response
    resp = schemas.BorrowResponse.from_orm(new_transaction)
    resp.book_title = book.title
    resp.username = target_user.username
    return resp

@router.post("/return", response_model=schemas.BorrowResponse)
def return_book(
    return_data: schemas.BorrowCreate, # We can reuse BorrowCreate schema (contains isbn and optional user_id)
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    target_user_id = current_user.id
    if return_data.user_id:
        if current_user.role not in ["admin", "librarian"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Sadece yönetici veya kütüphaneciler başkası adına kitap iade edebilir."
            )
        target_user_id = return_data.user_id

    # Find the active borrow transaction
    transaction = db.query(models.BorrowTransaction).filter(
        models.BorrowTransaction.user_id == target_user_id,
        models.BorrowTransaction.isbn == return_data.isbn,
        models.BorrowTransaction.status == "borrowed"
    ).first()
    
    if not transaction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bu kullanıcı ve kitap için aktif ödünç alma kaydı bulunamadı."
        )
        
    book = db.query(models.Book).filter(models.Book.isbn == transaction.isbn).first()
    
    # Check for pending reservations for this book
    next_reservation = None
    if book:
        next_reservation = db.query(models.Reservation).filter(
            models.Reservation.isbn == book.isbn,
            models.Reservation.status == "pending"
        ).order_by(models.Reservation.reservation_date.asc()).first()
        
    if next_reservation:
        # Fulfill reservation: convert it to active borrow for the reserving user
        next_reservation.status = "fulfilled"
        borrow_date = datetime.utcnow()
        due_date = borrow_date + timedelta(days=14)
        auto_borrow = models.BorrowTransaction(
            user_id=next_reservation.user_id,
            isbn=book.isbn,
            borrow_date=borrow_date,
            due_date=due_date,
            status="borrowed"
        )
        db.add(auto_borrow)
    else:
        if book:
            book.available_quantity = min(book.quantity, book.available_quantity + 1)
        
    transaction.return_date = datetime.utcnow()
    transaction.status = "returned"
    
    db.commit()
    db.refresh(transaction)
    
    # Fetch user & book details for response
    user = db.query(models.User).filter(models.User.id == transaction.user_id).first()
    resp = schemas.BorrowResponse.from_orm(transaction)
    if book:
        resp.book_title = book.title
    if user:
        resp.username = user.username
    return resp

@router.get("/history", response_model=List[schemas.BorrowResponse])
def get_borrow_history(
    user_id: Optional[int] = Query(None, description="Filter history by user ID (Admins/Librarians only)"),
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(models.BorrowTransaction)
    
    # Authorization checks
    if current_user.role not in ["admin", "librarian"]:
        # Students can only view their own history
        query = query.filter(models.BorrowTransaction.user_id == current_user.id)
    else:
        # Admins/Librarians can filter by user_id
        if user_id:
            query = query.filter(models.BorrowTransaction.user_id == user_id)
            
    transactions = query.order_by(models.BorrowTransaction.borrow_date.desc()).all()
    
    # Populate extra fields
    resp_list = []
    for tx in transactions:
        resp = schemas.BorrowResponse.from_orm(tx)
        if tx.book:
            resp.book_title = tx.book.title
        if tx.user:
            resp.username = tx.user.username
        resp_list.append(resp)
        
    return resp_list
