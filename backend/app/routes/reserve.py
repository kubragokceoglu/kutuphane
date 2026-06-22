from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List
from ..database import get_db
from .. import models, schemas, auth

router = APIRouter(prefix="/reserve", tags=["Reservations"])

@router.post("", response_model=schemas.ReservationResponse, status_code=status.HTTP_201_CREATED)
def create_reservation(
    reserve_data: schemas.ReservationCreate,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    # Fetch the book
    book = db.query(models.Book).filter(models.Book.isbn == reserve_data.isbn).first()
    if not book:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kitap bulunamadı."
        )

    # Check if the book is actually out of stock
    if book.available_quantity > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kitap şu an kütüphanede mevcut. Doğrudan ödünç alabilirsiniz."
        )

    # Check if the user already has this book borrowed and active
    active_borrow = db.query(models.BorrowTransaction).filter(
        models.BorrowTransaction.user_id == current_user.id,
        models.BorrowTransaction.isbn == reserve_data.isbn,
        models.BorrowTransaction.status == "borrowed"
    ).first()
    if active_borrow:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kitap zaten sizde ödünç durumda. Tekrar rezervasyon yapamazsınız."
        )

    # Check for duplicate pending reservation
    existing_reservation = db.query(models.Reservation).filter(
        models.Reservation.user_id == current_user.id,
        models.Reservation.isbn == reserve_data.isbn,
        models.Reservation.status == "pending"
    ).first()
    if existing_reservation:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kitap için zaten aktif bir rezervasyonunuz bulunmaktadır."
        )

    # Create reservation
    new_reservation = models.Reservation(
        user_id=current_user.id,
        isbn=book.isbn,
        reservation_date=datetime.utcnow(),
        status="pending"
    )
    db.add(new_reservation)
    db.commit()
    db.refresh(new_reservation)

    # Populate response data
    resp = schemas.ReservationResponse.from_orm(new_reservation)
    resp.book_title = book.title
    resp.username = current_user.username
    return resp

@router.get("/my", response_model=List[schemas.ReservationResponse])
def get_my_reservations(
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    reservations = db.query(models.Reservation).filter(
        models.Reservation.user_id == current_user.id
    ).order_by(models.Reservation.reservation_date.desc()).all()

    resp_list = []
    for r in reservations:
        resp = schemas.ReservationResponse.from_orm(r)
        if r.book:
            resp.book_title = r.book.title
        resp.username = current_user.username
        resp_list.append(resp)
    return resp_list

@router.get("/all", response_model=List[schemas.ReservationResponse])
def get_all_reservations(
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    reservations = db.query(models.Reservation).order_by(models.Reservation.reservation_date.desc()).all()

    resp_list = []
    for r in reservations:
        resp = schemas.ReservationResponse.from_orm(r)
        if r.book:
            resp.book_title = r.book.title
        if r.user:
            resp.username = r.user.username
        resp_list.append(resp)
    return resp_list

@router.post("/{reservation_id}/cancel", response_model=schemas.ReservationResponse)
def cancel_reservation(
    reservation_id: int,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    reservation = db.query(models.Reservation).filter(
        models.Reservation.reservation_id == reservation_id
    ).first()
    
    if not reservation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rezervasyon bulunamadı."
        )

    # Authorization check
    if reservation.user_id != current_user.id and current_user.role not in ["admin", "librarian"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bu rezervasyonu iptal etmeye yetkiniz yok."
        )

    if reservation.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Sadece bekleyen (pending) rezervasyonlar iptal edilebilir. Mevcut durum: {reservation.status}"
        )

    reservation.status = "cancelled"
    db.commit()
    db.refresh(reservation)

    resp = schemas.ReservationResponse.from_orm(reservation)
    if reservation.book:
        resp.book_title = reservation.book.title
    if reservation.user:
        resp.username = reservation.user.username
    return resp
