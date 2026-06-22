from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .database import engine, Base
from .routes import auth, books, borrow, reserve, reports
from .config import settings

# Initialize DB tables on startup
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Kaggle veri seti destekli, Dockerize edilmiş Kütüphane Yönetim Sistemi REST API",
    version="1.0.0"
)

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify the exact domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routes under /api
app.include_router(auth.router, prefix="/api")
app.include_router(books.router, prefix="/api")
app.include_router(borrow.router, prefix="/api")
app.include_router(reserve.router, prefix="/api")
app.include_router(reports.router, prefix="/api")

@app.get("/")
def read_root():
    return {
        "status": "online",
        "message": "Kütüphane Yönetim Sistemi API'sine Hoş Geldiniz",
        "docs_url": "/docs"
    }
