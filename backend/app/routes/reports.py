from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
from datetime import datetime
from typing import List, Dict, Any
from ..database import get_db
from .. import models, schemas, auth

router = APIRouter(prefix="/reports", tags=["Reports & Analytics"])

@router.get("/popular-books", response_model=List[schemas.PopularBookReport])
def get_popular_books(db: Session = Depends(get_db)):
    """Returns the top 10 most borrowed books."""
    results = db.query(
        models.Book.isbn,
        models.Book.title,
        models.Book.author,
        func.count(models.BorrowTransaction.transaction_id).label("borrow_count")
    ).join(
        models.BorrowTransaction, models.Book.isbn == models.BorrowTransaction.isbn
    ).group_by(
        models.Book.isbn, models.Book.title, models.Book.author
    ).order_by(
        desc("borrow_count")
    ).limit(10).all()

    return [
        schemas.PopularBookReport(
            isbn=r.isbn,
            title=r.title,
            author=r.author,
            borrow_count=r.borrow_count
        ) for r in results
    ]

@router.get("/active-users", response_model=List[schemas.ActiveUserReport])
def get_active_users(
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    """Returns the top 10 users with the most borrow transactions."""
    results = db.query(
        models.User.id,
        models.User.username,
        models.User.email,
        func.count(models.BorrowTransaction.transaction_id).label("borrow_count")
    ).join(
        models.BorrowTransaction, models.User.id == models.BorrowTransaction.user_id
    ).group_by(
        models.User.id, models.User.username, models.User.email
    ).order_by(
        desc("borrow_count")
    ).limit(10).all()

    return [
        schemas.ActiveUserReport(
            user_id=r.id,
            username=r.username,
            email=r.email,
            borrow_count=r.borrow_count
        ) for r in results
    ]

@router.get("/currently-borrowed", response_model=List[schemas.BorrowResponse])
def get_currently_borrowed(
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    """Returns all currently borrowed (not yet returned) books."""
    transactions = db.query(models.BorrowTransaction).filter(
        models.BorrowTransaction.status == "borrowed"
    ).order_by(models.BorrowTransaction.borrow_date.desc()).all()

    resp_list = []
    for tx in transactions:
        resp = schemas.BorrowResponse.from_orm(tx)
        if tx.book:
            resp.book_title = tx.book.title
        if tx.user:
            resp.username = tx.user.username
        resp_list.append(resp)
    return resp_list

@router.get("/overdue", response_model=List[schemas.OverdueBookReport])
def get_overdue_books(
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    """Returns all borrow transactions that are overdue (due_date < now and status is borrowed)."""
    now = datetime.utcnow()
    results = db.query(
        models.BorrowTransaction,
        models.User.username,
        models.User.email,
        models.Book.title
    ).join(
        models.User, models.BorrowTransaction.user_id == models.User.id
    ).join(
        models.Book, models.BorrowTransaction.isbn == models.Book.isbn
    ).filter(
        models.BorrowTransaction.status == "borrowed",
        models.BorrowTransaction.due_date < now
    ).order_by(
        models.BorrowTransaction.due_date.asc()
    ).all()

    resp_list = []
    for tx, username, email, title in results:
        days_overdue = (now - tx.due_date).days
        resp_list.append(
            schemas.OverdueBookReport(
                transaction_id=tx.transaction_id,
                username=username,
                email=email,
                isbn=tx.isbn,
                title=title,
                borrow_date=tx.borrow_date,
                due_date=tx.due_date,
                days_overdue=max(0, days_overdue)
            )
        )
    return resp_list

@router.get("/monthly-stats", response_model=List[schemas.MonthlyStatsReport])
def get_monthly_stats(
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    """Returns monthly borrow counts for the current year."""
    dialect_name = db.bind.dialect.name
    if dialect_name == "sqlite":
        month_expr = func.strftime('%Y-%m', models.BorrowTransaction.borrow_date)
    else:
        month_expr = func.to_char(models.BorrowTransaction.borrow_date, 'YYYY-MM')

    results = db.query(
        month_expr.label("month"),
        func.count(models.BorrowTransaction.transaction_id).label("borrow_count")
    ).group_by(
        "month"
    ).order_by(
        "month"
    ).all()

    # If database is empty or running on sqlite for local dev (fallback), handles string conversions
    # Since postgres is required, this is perfect.
    return [
        schemas.MonthlyStatsReport(
            month=r.month,
            borrow_count=r.borrow_count
        ) for r in results
    ]

@router.get("/summary", response_model=Dict[str, Any])
def get_dashboard_summary(
    current_user: models.User = Depends(auth.require_roles(["admin", "librarian"])),
    db: Session = Depends(get_db)
):
    """Returns overall summary statistics for the librarian dashboard."""
    now = datetime.utcnow()
    total_books = db.query(models.Book).count()
    total_users = db.query(models.User).count()
    active_borrows = db.query(models.BorrowTransaction).filter(models.BorrowTransaction.status == "borrowed").count()
    overdue_borrows = db.query(models.BorrowTransaction).filter(
        models.BorrowTransaction.status == "borrowed",
        models.BorrowTransaction.due_date < now
    ).count()
    pending_reservations = db.query(models.Reservation).filter(models.Reservation.status == "pending").count()

    return {
        "total_books": total_books,
        "total_users": total_users,
        "active_borrows": active_borrows,
        "overdue_borrows": overdue_borrows,
        "pending_reservations": pending_reservations
    }
