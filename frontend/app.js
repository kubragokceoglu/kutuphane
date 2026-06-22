/* ==========================================================================
   Kütüphane Yönetim Sistemi - Core JS Application Controller
   ========================================================================== */

// Smart API configuration: works on local dev, double-click file://, and production Nginx proxy
const API_BASE = (window.location.protocol === 'file:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'http://localhost:8000/api'
    : (window.location.port && window.location.port !== '80' && window.location.port !== '443')
        ? `${window.location.protocol}//${window.location.hostname}:8000/api`
        : `${window.location.origin}/api`;

// Application State
const state = {
    token: localStorage.getItem('token') || null,
    user: JSON.parse(localStorage.getItem('user')) || null,
    currentView: 'books-view',
    books: [],
    booksOffset: 0,
    booksLimit: 20,
    booksSearch: '',
    manageBooksOffset: 0,
    manageBooksLimit: 20,
    manageBooksSearch: '',
    activeEditIsbn: null
};

// --- Toast Notifications ---
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let iconClass = 'fa-check-circle';
    if (type === 'error') iconClass = 'fa-times-circle';
    if (type === 'warning') iconClass = 'fa-exclamation-circle';
    
    toast.innerHTML = `
        <i class="fa-solid ${iconClass}"></i>
        <span>${message}</span>
    `;
    
    container.appendChild(toast);
    
    // Auto remove after 4 seconds
    setTimeout(() => {
        toast.style.animation = 'toastSlideIn 0.3s ease-out reverse';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// --- Fetch Wrapper with Authentication ---
async function apiFetch(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    
    // Setup headers
    options.headers = options.headers || {};
    if (state.token) {
        options.headers['Authorization'] = `Bearer ${state.token}`;
    }
    
    if (!(options.body instanceof FormData) && typeof options.body === 'object') {
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(options.body);
    }
    
    try {
        const response = await fetch(url, options);
        
        // Handle 204 No Content
        if (response.status === 204) {
            return null;
        }
        
        const data = await response.json();
        
        if (!response.ok) {
            // Handle expired token
            if (response.status === 401 && state.token) {
                logout();
                showToast("Oturumunuz sona erdi. Lütfen tekrar giriş yapın.", "error");
            }
            throw new Error(data.detail || 'Bir hata oluştu.');
        }
        
        return data;
    } catch (error) {
        console.error(`API Fetch Error [${endpoint}]:`, error);
        throw error;
    }
}

// --- Auth Utilities ---
function login(token, user) {
    state.token = token;
    state.user = user;
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    
    updateUIForAuth();
    showToast(`Hoş geldiniz, ${user.username}!`);
    
    // Go to catalog after login
    switchView('books-view');
}

function logout() {
    state.token = null;
    state.user = null;
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    
    updateUIForAuth();
    showToast("Başarıyla çıkış yapıldı.");
    switchView('books-view');
}

function updateUIForAuth() {
    const guestControls = document.getElementById('guest-controls');
    const userControls = document.getElementById('user-controls');
    const headerUser = document.getElementById('header-user');
    const sidebar = document.getElementById('sidebar');
    const navUsername = document.getElementById('nav-username');
    const navRole = document.getElementById('nav-role');
    const avatarIcon = document.getElementById('avatar-icon');
    
    // Hide role specific items
    document.querySelectorAll('.student-only').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.staff-only').forEach(el => el.classList.add('hidden'));
    
    if (state.token && state.user) {
        guestControls.classList.add('hidden');
        userControls.classList.remove('hidden');
        headerUser.textContent = state.user.username;
        
        // Setup Sidebar
        sidebar.classList.remove('hidden');
        navUsername.textContent = state.user.username;
        
        let roleName = 'Öğrenci';
        avatarIcon.className = 'fa-solid fa-graduation-cap';
        
        if (state.user.role === 'admin') {
            roleName = 'Yönetici';
            avatarIcon.className = 'fa-solid fa-user-shield';
            document.querySelectorAll('.staff-only').forEach(el => el.classList.remove('hidden'));
        } else if (state.user.role === 'librarian') {
            roleName = 'Kütüphaneci';
            avatarIcon.className = 'fa-solid fa-user-tie';
            document.querySelectorAll('.staff-only').forEach(el => el.classList.remove('hidden'));
        } else {
            // Student
            document.querySelectorAll('.student-only').forEach(el => el.classList.remove('hidden'));
        }
        navRole.textContent = roleName;
    } else {
        guestControls.classList.remove('hidden');
        userControls.classList.add('hidden');
        sidebar.classList.add('hidden');
    }
}

// --- View Router ---
function switchView(viewId) {
    // Hide all views
    document.querySelectorAll('.view-panel').forEach(panel => {
        panel.classList.add('hidden');
    });
    
    // Show target view
    const targetPanel = document.getElementById(viewId);
    if (targetPanel) {
        targetPanel.classList.remove('hidden');
    }
    
    state.currentView = viewId;
    
    // Update active class in sidebar
    document.querySelectorAll('.sidebar-nav li').forEach(li => {
        li.classList.remove('active');
        if (li.dataset.view === viewId) {
            li.classList.add('active');
        }
    });
    
    // Set Page Title
    const titleEl = document.getElementById('view-title');
    const titles = {
        'books-view': 'Kitap Kataloğu',
        'auth-view': 'Giriş / Kayıt',
        'student-borrows-view': 'Ödünç Aldığım Kitaplar',
        'student-reservations-view': 'Kitap Rezervasyonlarım',
        'dashboard-view': 'Kütüphane Yönetim Paneli',
        'manage-books-view': 'Kitap Kataloğu Yönetimi',
        'manage-borrows-view': 'Ödünç / İade İşlemleri',
        'manage-reservations-view': 'Rezervasyon Talepleri'
    };
    titleEl.textContent = titles[viewId] || 'Kütüphane Sistemi';
    
    // Load View Data
    onViewLoaded(viewId);
}

function onViewLoaded(viewId) {
    if (viewId === 'books-view') {
        state.booksOffset = 0;
        fetchBooks(true);
    } else if (viewId === 'student-borrows-view') {
        fetchStudentBorrows();
    } else if (viewId === 'student-reservations-view') {
        fetchStudentReservations();
    } else if (viewId === 'dashboard-view') {
        fetchDashboardData();
    } else if (viewId === 'manage-books-view') {
        state.manageBooksOffset = 0;
        fetchManageBooks(true);
    } else if (viewId === 'manage-borrows-view') {
        fetchManageBorrows();
    } else if (viewId === 'manage-reservations-view') {
        fetchManageReservations();
    }
}

// --- 1. Catalog Page Functions ---
async function fetchBooks(reset = false) {
    const grid = document.getElementById('books-grid');
    const loadMoreBtn = document.getElementById('load-more-btn');
    
    if (reset) {
        grid.innerHTML = '<div class="loading-spinner"><i class="fa-solid fa-spinner fa-spin"></i> Kitaplar yükleniyor...</div>';
        state.booksOffset = 0;
    }
    
    try {
        let endpoint = `/books?skip=${state.booksOffset}&limit=${state.booksLimit}`;
        if (state.booksSearch) {
            endpoint += `&search=${encodeURIComponent(state.booksSearch)}`;
        }
        
        const books = await apiFetch(endpoint);
        
        if (reset) grid.innerHTML = '';
        
        if (books.length === 0) {
            if (reset) {
                grid.innerHTML = '<div class="loading-spinner">Aradığınız kriterlere uygun kitap bulunamadı.</div>';
            }
            loadMoreBtn.style.display = 'none';
            return;
        }
        
        renderBookCards(books, grid);
        
        state.booksOffset += books.length;
        
        if (books.length < state.booksLimit) {
            loadMoreBtn.style.display = 'none';
        } else {
            loadMoreBtn.style.display = 'block';
        }
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function renderBookCards(books, container) {
    books.forEach(book => {
        const card = document.createElement('div');
        card.className = 'book-card';
        
        const isAvailable = book.available_quantity > 0;
        const badgeClass = isAvailable ? 'badge-success' : 'badge-danger';
        const badgeText = isAvailable ? `Mevcut (${book.available_quantity})` : 'Tükendi';
        
        // Check if image URL looks valid
        const hasImage = book.image_url_m && book.image_url_m.startsWith('http');
        const coverHtml = hasImage 
            ? `<img src="${book.image_url_m}" class="book-cover" alt="${book.title}" onerror="this.src='https://placehold.co/180x240/1e293b/94a3b8?text=Görsel+Yok'">`
            : `<div class="book-cover-placeholder">
                 <i class="fa-solid fa-book"></i>
                 <span>${book.title.substring(0, 15)}...</span>
               </div>`;
               
        // Action Button logic:
        let actionBtnHtml = '';
        if (state.token) {
            if (isAvailable) {
                actionBtnHtml = `<button class="btn btn-primary btn-sm book-action-btn" onclick="handleBorrowAction('${book.isbn}')">
                                    <i class="fa-solid fa-hand-holding-hand"></i> Ödünç Al
                                 </button>`;
            } else {
                actionBtnHtml = `<button class="btn btn-warning btn-sm book-action-btn" onclick="handleReserveAction('${book.isbn}')">
                                    <i class="fa-solid fa-clock"></i> Rezervasyon Yap
                                 </button>`;
            }
        } else {
            actionBtnHtml = `<button class="btn btn-secondary btn-sm book-action-btn" onclick="switchView('auth-view')">
                                Giriş Yapıp Ödünç Al
                             </button>`;
        }
        
        card.innerHTML = `
            <div class="book-badge-row">
                <span class="badge ${badgeClass}">${badgeText}</span>
            </div>
            <div class="book-cover-container">
                ${coverHtml}
            </div>
            <div class="book-details-wrapper">
                <h4 class="book-title" title="${book.title}">${book.title}</h4>
                <p class="book-author">${book.author}</p>
                <div class="book-meta">
                    <span><strong>Yazar:</strong> ${book.author}</span>
                    <span><strong>Yayıncı:</strong> ${book.publisher}</span>
                    <span><strong>Yıl:</strong> ${book.year}</span>
                    <span><strong>ISBN:</strong> ${book.isbn}</span>
                </div>
                ${actionBtnHtml}
            </div>
        `;
        container.appendChild(card);
    });
}

// Global actions to click borrow/reserve directly
window.handleBorrowAction = async function(isbn) {
    try {
        await apiFetch('/borrow', {
            method: 'POST',
            body: { isbn }
        });
        showToast("Kitap başarıyla ödünç alındı. Keyifli okumalar!");
        fetchBooks(true); // reload
    } catch (err) {
        showToast(err.message, 'error');
    }
};

window.handleReserveAction = async function(isbn) {
    try {
        await apiFetch('/reserve', {
            method: 'POST',
            body: { isbn }
        });
        showToast("Rezervasyonunuz oluşturuldu. Kitap iade edildiğinde size atanacaktır.");
        fetchBooks(true); // reload
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// --- 2. Student Borrows ---
async function fetchStudentBorrows() {
    const list = document.getElementById('student-borrows-list');
    list.innerHTML = '<tr><td colspan="6" class="text-center"><i class="fa-solid fa-spinner fa-spin"></i> Yükleniyor...</td></tr>';
    
    try {
        const borrows = await apiFetch('/borrow/history');
        // Filter only active borrows for the student dashboard
        const active = borrows.filter(b => b.status === 'borrowed');
        
        list.innerHTML = '';
        if (active.length === 0) {
            list.innerHTML = '<tr><td colspan="6" class="text-center">Şu anda ödünç aldığınız aktif bir kitap bulunmamaktadır.</td></tr>';
            return;
        }
        
        active.forEach(b => {
            const borrowDate = new Date(b.borrow_date).toLocaleDateString('tr-TR');
            const dueDate = new Date(b.due_date).toLocaleDateString('tr-TR');
            const isOverdue = new Date() > new Date(b.due_date);
            const statusBadge = isOverdue 
                ? '<span class="badge badge-danger">Gecikmiş</span>'
                : '<span class="badge badge-success">Ödünçte</span>';
                
            const row = document.createElement('tr');
            row.innerHTML = `
                <td><strong>${b.book_title || 'Kitap Adı'}</strong></td>
                <td><code>${b.isbn}</code></td>
                <td>${borrowDate}</td>
                <td>${dueDate}</td>
                <td>${statusBadge}</td>
                <td>
                    <button class="btn btn-secondary btn-sm" onclick="handleReturnAction('${b.isbn}')">
                        <i class="fa-solid fa-rotate-left"></i> İade Et
                    </button>
                </td>
            `;
            list.appendChild(row);
        });
    } catch (err) {
        showToast(err.message, 'error');
    }
}

window.handleReturnAction = async function(isbn) {
    try {
        await apiFetch('/borrow/return', {
            method: 'POST',
            body: { isbn }
        });
        showToast("Kitap başarıyla iade edildi. Teşekkürler!");
        fetchStudentBorrows();
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// --- 3. Student Reservations ---
async function fetchStudentReservations() {
    const list = document.getElementById('student-reservations-list');
    list.innerHTML = '<tr><td colspan="5" class="text-center"><i class="fa-solid fa-spinner fa-spin"></i> Yükleniyor...</td></tr>';
    
    try {
        const reservations = await apiFetch('/reserve/my');
        list.innerHTML = '';
        if (reservations.length === 0) {
            list.innerHTML = '<tr><td colspan="5" class="text-center">Rezervasyon talebiniz bulunmamaktadır.</td></tr>';
            return;
        }
        
        reservations.forEach(r => {
            const date = new Date(r.reservation_date).toLocaleDateString('tr-TR');
            let statusBadge = '';
            let cancelBtn = '';
            
            if (r.status === 'pending') {
                statusBadge = '<span class="badge badge-warning">Sırada Bekliyor</span>';
                cancelBtn = `<button class="btn btn-danger btn-sm" onclick="handleCancelReservation('${r.reservation_id}')">İptal Et</button>`;
            } else if (r.status === 'fulfilled') {
                statusBadge = '<span class="badge badge-success">Teslim Edildi</span>';
            } else {
                statusBadge = '<span class="badge badge-danger">İptal Edildi</span>';
            }
            
            const row = document.createElement('tr');
            row.innerHTML = `
                <td><strong>${r.book_title || 'Kitap Adı'}</strong></td>
                <td><code>${r.isbn}</code></td>
                <td>${date}</td>
                <td>${statusBadge}</td>
                <td>${cancelBtn}</td>
            `;
            list.appendChild(row);
        });
    } catch (err) {
        showToast(err.message, 'error');
    }
}

window.handleCancelReservation = async function(id) {
    try {
        await apiFetch(`/reserve/${id}/cancel`, { method: 'POST' });
        showToast("Rezervasyon başarıyla iptal edildi.");
        fetchStudentReservations();
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// --- 4. Librarian Dashboard ---
async function fetchDashboardData() {
    try {
        // Load summary counts
        const stats = await apiFetch('/reports/summary');
        document.getElementById('stat-total-books').textContent = stats.total_books;
        document.getElementById('stat-total-users').textContent = stats.total_users;
        document.getElementById('stat-active-borrows').textContent = stats.active_borrows;
        document.getElementById('stat-overdue-borrows').textContent = stats.overdue_borrows;
        document.getElementById('stat-pending-reservations').textContent = stats.pending_reservations;
        
        // Load popular books
        const popular = await apiFetch('/reports/popular-books');
        const popularList = document.getElementById('popular-books-list');
        popularList.innerHTML = '';
        if (popular.length === 0) {
            popularList.innerHTML = '<li class="text-center py-4">Henüz veri yok.</li>';
        } else {
            popular.forEach((b, idx) => {
                const li = document.createElement('li');
                li.innerHTML = `
                    <div class="report-list-details">
                        <span class="report-list-title">${idx + 1}. ${b.title}</span>
                        <span class="report-list-subtitle">${b.author} (ISBN: ${b.isbn})</span>
                    </div>
                    <span class="report-list-value">${b.borrow_count} Okuma</span>
                `;
                popularList.appendChild(li);
            });
        }
        
        // Load active users
        const activeUsers = await apiFetch('/reports/active-users');
        const activeUsersList = document.getElementById('active-users-list');
        activeUsersList.innerHTML = '';
        if (activeUsers.length === 0) {
            activeUsersList.innerHTML = '<li class="text-center py-4">Henüz veri yok.</li>';
        } else {
            activeUsers.forEach((u, idx) => {
                const li = document.createElement('li');
                li.innerHTML = `
                    <div class="report-list-details">
                        <span class="report-list-title">${idx + 1}. ${u.username}</span>
                        <span class="report-list-subtitle">${u.email}</span>
                    </div>
                    <span class="report-list-value">${u.borrow_count} Ödünç</span>
                `;
                activeUsersList.appendChild(li);
            });
        }
        
        // Load overdue list
        const overdue = await apiFetch('/reports/overdue');
        const overdueTable = document.getElementById('overdue-books-table-body');
        overdueTable.innerHTML = '';
        if (overdue.length === 0) {
            overdueTable.innerHTML = '<tr><td colspan="4" class="text-center">Gecikmiş kitap bulunmamaktadır.</td></tr>';
        } else {
            overdue.forEach(o => {
                const dateStr = new Date(o.due_date).toLocaleDateString('tr-TR');
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td><strong>${o.username}</strong></td>
                    <td class="text-ellipsis" style="max-width: 150px;">${o.title}</td>
                    <td>${dateStr}</td>
                    <td><span class="badge badge-danger">${o.days_overdue} Gün Gecikti</span></td>
                `;
                overdueTable.appendChild(row);
            });
        }
        
        // Load monthly stats & draw custom SVG bar chart
        const monthly = await apiFetch('/reports/monthly-stats');
        drawMonthlyChart(monthly);
        
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function drawMonthlyChart(data) {
    const container = document.getElementById('monthly-chart-container');
    container.innerHTML = '';
    
    if (data.length === 0) {
        container.innerHTML = '<div class="loading-spinner">Henüz aylık ödünç alma verisi bulunmuyor.</div>';
        return;
    }
    
    // Sort chronological
    data.sort((a, b) => a.month.localeCompare(b.month));
    
    const maxVal = Math.max(...data.map(d => d.borrow_count), 5);
    
    data.forEach(d => {
        const heightPct = Math.min(100, Math.max(10, (d.borrow_count / maxVal) * 80));
        
        // Convert YYYY-MM to Turkish Month name abbreviation
        const dateParts = d.month.split('-');
        const monthNum = parseInt(dateParts[1]);
        const months = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
        const monthLabel = months[monthNum - 1] + ' ' + dateParts[0].substring(2);
        
        const barWrapper = document.createElement('div');
        barWrapper.className = 'chart-bar-wrapper';
        barWrapper.innerHTML = `
            <span class="chart-bar-value">${d.borrow_count}</span>
            <div class="chart-bar-container">
                <div class="chart-bar-fill" style="height: ${heightPct}%"></div>
            </div>
            <span class="chart-bar-label">${monthLabel}</span>
        `;
        container.appendChild(barWrapper);
    });
}

// --- 5. Manage Books Panel ---
async function fetchManageBooks(reset = false) {
    const list = document.getElementById('manage-books-list');
    const loadMoreBtn = document.getElementById('manage-load-more-btn');
    
    if (reset) {
        list.innerHTML = '<tr><td colspan="8" class="text-center"><i class="fa-solid fa-spinner fa-spin"></i> Yükleniyor...</td></tr>';
        state.manageBooksOffset = 0;
    }
    
    try {
        let endpoint = `/books?skip=${state.manageBooksOffset}&limit=${state.manageBooksLimit}`;
        if (state.manageBooksSearch) {
            endpoint += `&search=${encodeURIComponent(state.manageBooksSearch)}`;
        }
        
        const books = await apiFetch(endpoint);
        
        if (reset) list.innerHTML = '';
        
        if (books.length === 0) {
            if (reset) {
                list.innerHTML = '<tr><td colspan="8" class="text-center">Kitap bulunamadı.</td></tr>';
            }
            loadMoreBtn.style.display = 'none';
            return;
        }
        
        books.forEach(b => {
            const hasImage = b.image_url_s && b.image_url_s.startsWith('http');
            const imgHtml = hasImage 
                ? `<img src="${b.image_url_s}" class="table-book-cover" alt="kapak">`
                : `<i class="fa-solid fa-book" style="font-size: 24px; color: var(--text-muted)"></i>`;
                
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${imgHtml}</td>
                <td><code>${b.isbn}</code></td>
                <td><strong>${b.title}</strong></td>
                <td>${b.author}</td>
                <td>${b.publisher}</td>
                <td>${b.year}</td>
                <td><span class="badge ${b.available_quantity > 0 ? 'badge-success' : 'badge-danger'}">${b.available_quantity} / ${b.quantity}</span></td>
                <td>
                    <div class="manage-books-list-actions">
                        <button class="action-icon-btn edit-btn" onclick="openEditBookModal('${b.isbn}')" title="Düzenle">
                            <i class="fa-solid fa-pencil"></i>
                        </button>
                        <button class="action-icon-btn delete-btn" onclick="handleDeleteBook('${b.isbn}')" title="Sil">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </td>
            `;
            list.appendChild(row);
        });
        
        state.manageBooksOffset += books.length;
        
        if (books.length < state.manageBooksLimit) {
            loadMoreBtn.style.display = 'none';
        } else {
            loadMoreBtn.style.display = 'block';
        }
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Book add/edit actions
window.openEditBookModal = async function(isbn) {
    state.activeEditIsbn = isbn;
    document.getElementById('book-modal-title').textContent = 'Kitap Bilgilerini Düzenle';
    
    // Disable ISBN input since it's the primary key
    document.getElementById('book-isbn').disabled = true;
    
    try {
        const book = await apiFetch(`/books/${isbn}`);
        document.getElementById('book-isbn').value = book.isbn;
        document.getElementById('book-title').value = book.title;
        document.getElementById('book-author').value = book.author;
        document.getElementById('book-publisher').value = book.publisher;
        document.getElementById('book-year').value = book.year;
        document.getElementById('book-quantity').value = book.quantity;
        document.getElementById('book-image-url').value = book.image_url_l || '';
        
        openModal('book-modal');
    } catch (err) {
        showToast(err.message, 'error');
    }
};

window.handleDeleteBook = async function(isbn) {
    if (!confirm(`${isbn} ISBN kodlu kitabı silmek istediğinize emin misiniz?`)) {
        return;
    }
    
    try {
        await apiFetch(`/books/${isbn}`, { method: 'DELETE' });
        showToast("Kitap başarıyla silindi.");
        fetchManageBooks(true);
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// --- 6. Manage Borrows (Staff) ---
async function fetchManageBorrows() {
    const list = document.getElementById('manage-borrows-list');
    list.innerHTML = '<tr><td colspan="9" class="text-center"><i class="fa-solid fa-spinner fa-spin"></i> Yükleniyor...</td></tr>';
    
    try {
        const borrows = await apiFetch('/borrow/history');
        list.innerHTML = '';
        if (borrows.length === 0) {
            list.innerHTML = '<tr><td colspan="9" class="text-center">Ödünç alma kaydı bulunamadı.</td></tr>';
            return;
        }
        
        borrows.forEach(b => {
            const borrowDate = new Date(b.borrow_date).toLocaleDateString('tr-TR');
            const dueDate = new Date(b.due_date).toLocaleDateString('tr-TR');
            const returnDate = b.return_date ? new Date(b.return_date).toLocaleDateString('tr-TR') : '-';
            
            let statusBadge = '';
            let returnBtn = '';
            
            if (b.status === 'borrowed') {
                const isOverdue = new Date() > new Date(b.due_date);
                statusBadge = isOverdue 
                    ? '<span class="badge badge-danger">Gecikmiş</span>'
                    : '<span class="badge badge-success">Ödünçte</span>';
                
                returnBtn = `<button class="btn btn-secondary btn-sm" onclick="handleStaffReturnAction('${b.isbn}', ${b.user_id})">
                                <i class="fa-solid fa-arrow-rotate-left"></i> Teslim Al
                             </button>`;
            } else {
                statusBadge = '<span class="badge badge-info">İade Edildi</span>';
            }
            
            const row = document.createElement('tr');
            row.innerHTML = `
                <td><code>#${b.transaction_id}</code></td>
                <td><strong>${b.username || 'ID: ' + b.user_id}</strong></td>
                <td><code>${b.isbn}</code></td>
                <td class="text-ellipsis" style="max-width: 180px;" title="${b.book_title}">${b.book_title || '-'}</td>
                <td>${borrowDate}</td>
                <td>${dueDate}</td>
                <td>${returnDate}</td>
                <td>${statusBadge}</td>
                <td>${returnBtn}</td>
            `;
            list.appendChild(row);
        });
    } catch (err) {
        showToast(err.message, 'error');
    }
}

window.handleStaffReturnAction = async function(isbn, userId) {
    try {
        await apiFetch('/borrow/return', {
            method: 'POST',
            body: { isbn, user_id: userId }
        });
        showToast("Kitap teslim alındı.");
        fetchManageBorrows();
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// --- 7. Manage Reservations (Staff) ---
async function fetchManageReservations() {
    const list = document.getElementById('manage-reservations-list');
    list.innerHTML = '<tr><td colspan="7" class="text-center"><i class="fa-solid fa-spinner fa-spin"></i> Yükleniyor...</td></tr>';
    
    try {
        const reservations = await apiFetch('/reserve/all');
        list.innerHTML = '';
        if (reservations.length === 0) {
            list.innerHTML = '<tr><td colspan="7" class="text-center">Rezervasyon kaydı bulunamadı.</td></tr>';
            return;
        }
        
        reservations.forEach(r => {
            const date = new Date(r.reservation_date).toLocaleDateString('tr-TR');
            let statusBadge = '';
            let cancelBtn = '';
            
            if (r.status === 'pending') {
                statusBadge = '<span class="badge badge-warning">Kuyrukta</span>';
                cancelBtn = `<button class="btn btn-danger btn-sm btn-sm-action" onclick="handleStaffCancelReservation('${r.reservation_id}')">İptal Et</button>`;
            } else if (r.status === 'fulfilled') {
                statusBadge = '<span class="badge badge-success">Tamamlandı</span>';
            } else {
                statusBadge = '<span class="badge badge-danger">İptal Edildi</span>';
            }
            
            const row = document.createElement('tr');
            row.innerHTML = `
                <td><code>#${r.reservation_id}</code></td>
                <td><strong>${r.username || 'ID: ' + r.user_id}</strong></td>
                <td><code>${r.isbn}</code></td>
                <td class="text-ellipsis" style="max-width: 200px;">${r.book_title || '-'}</td>
                <td>${date}</td>
                <td>${statusBadge}</td>
                <td>${cancelBtn}</td>
            `;
            list.appendChild(row);
        });
    } catch (err) {
        showToast(err.message, 'error');
    }
}

window.handleStaffCancelReservation = async function(id) {
    try {
        await apiFetch(`/reserve/${id}/cancel`, { method: 'POST' });
        showToast("Rezervasyon iptal edildi.");
        fetchManageReservations();
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// --- Modal Helper Functions ---
function openModal(modalId) {
    document.getElementById(modalId).classList.remove('hidden');
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.add('hidden');
}

// --- Event Listeners Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    // Check initial auth UI state
    updateUIForAuth();
    
    // Initial view load
    switchView('books-view');
    
    // Sidebar toggle (Mobile/Responsive)
    const toggleSidebarBtn = document.getElementById('toggle-sidebar-btn');
    const closeSidebarBtn = document.getElementById('close-sidebar-btn');
    const sidebar = document.getElementById('sidebar');
    
    toggleSidebarBtn.addEventListener('click', () => {
        sidebar.classList.toggle('hidden');
    });
    
    closeSidebarBtn.addEventListener('click', () => {
        sidebar.classList.add('hidden');
    });
    
    // Sidebar Nav Clicks
    document.querySelectorAll('.sidebar-nav li').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const viewId = item.dataset.view;
            if (viewId) {
                switchView(viewId);
                // Close sidebar on mobile after clicking
                if (window.innerWidth <= 768) {
                    sidebar.classList.add('hidden');
                }
            }
        });
    });
    
    // Auth page redirects
    document.getElementById('show-login-btn').addEventListener('click', () => {
        switchView('auth-view');
        document.getElementById('login-card').classList.remove('hidden');
        document.getElementById('register-card').classList.add('hidden');
    });
    
    document.getElementById('show-register-btn').addEventListener('click', () => {
        switchView('auth-view');
        document.getElementById('login-card').classList.add('hidden');
        document.getElementById('register-card').classList.remove('hidden');
    });
    
    document.getElementById('switch-to-register').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('login-card').classList.add('hidden');
        document.getElementById('register-card').classList.remove('hidden');
    });
    
    document.getElementById('switch-to-login').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('login-card').classList.remove('hidden');
        document.getElementById('register-card').classList.add('hidden');
    });
    
    document.getElementById('logout-btn').addEventListener('click', logout);
    
    // 1. Auth Form Submissions
    document.getElementById('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value;
        const password = document.getElementById('login-password').value;
        
        try {
            const data = await apiFetch('/auth/login', {
                method: 'POST',
                body: { username, password }
            });
            login(data.access_token, {
                username: data.username,
                role: data.role,
                id: data.user_id
            });
        } catch (err) {
            showToast(err.message, 'error');
        }
    });
    
    document.getElementById('register-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('reg-username').value;
        const email = document.getElementById('reg-email').value;
        const password = document.getElementById('reg-password').value;
        const role = document.getElementById('reg-role').value;
        
        try {
            await apiFetch('/auth/register', {
                method: 'POST',
                body: { username, email, password, role }
            });
            showToast("Kayıt işlemi başarılı! Şimdi giriş yapabilirsiniz.");
            document.getElementById('register-card').classList.add('hidden');
            document.getElementById('login-card').classList.remove('hidden');
            document.getElementById('login-username').value = username;
            document.getElementById('login-password').value = password;
        } catch (err) {
            showToast(err.message, 'error');
        }
    });
    
    // 2. Catalog Search & Load More
    const searchInput = document.getElementById('search-input');
    const searchBtn = document.getElementById('search-btn');
    const loadMoreBtn = document.getElementById('load-more-btn');
    
    searchBtn.addEventListener('click', () => {
        state.booksSearch = searchInput.value;
        fetchBooks(true);
    });
    
    searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            state.booksSearch = searchInput.value;
            fetchBooks(true);
        }
    });
    
    loadMoreBtn.addEventListener('click', () => {
        fetchBooks(false);
    });
    
    // 3. Manage Books Form & Modal Action
    const bookForm = document.getElementById('book-form');
    document.getElementById('add-book-btn').addEventListener('click', () => {
        state.activeEditIsbn = null;
        bookForm.reset();
        document.getElementById('book-isbn').disabled = false;
        document.getElementById('book-modal-title').textContent = 'Yeni Kitap Ekle';
        openModal('book-modal');
    });
    
    bookForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const isbn = document.getElementById('book-isbn').value;
        const title = document.getElementById('book-title').value;
        const author = document.getElementById('book-author').value;
        const publisher = document.getElementById('book-publisher').value;
        const year = parseInt(document.getElementById('book-year').value);
        const quantity = parseInt(document.getElementById('book-quantity').value);
        const imageUrl = document.getElementById('book-image-url').value;
        
        const bookPayload = {
            isbn, title, author, publisher, year, quantity,
            image_url_s: imageUrl,
            image_url_m: imageUrl,
            image_url_l: imageUrl
        };
        
        try {
            if (state.activeEditIsbn) {
                // Edit existing
                await apiFetch(`/books/${state.activeEditIsbn}`, {
                    method: 'PUT',
                    body: bookPayload
                });
                showToast("Kitap bilgileri başarıyla güncellendi.");
            } else {
                // Add new
                await apiFetch('/books', {
                    method: 'POST',
                    body: bookPayload
                });
                showToast("Yeni kitap başarıyla eklendi.");
            }
            closeModal('book-modal');
            fetchManageBooks(true);
        } catch (err) {
            showToast(err.message, 'error');
        }
    });
    
    // Manage books search
    const manageSearchInput = document.getElementById('manage-search-input');
    const manageSearchBtn = document.getElementById('manage-search-btn');
    const manageLoadMoreBtn = document.getElementById('manage-load-more-btn');
    
    manageSearchBtn.addEventListener('click', () => {
        state.manageBooksSearch = manageSearchInput.value;
        fetchManageBooks(true);
    });
    
    manageSearchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            state.manageBooksSearch = manageSearchInput.value;
            fetchManageBooks(true);
        }
    });
    
    manageLoadMoreBtn.addEventListener('click', () => {
        fetchManageBooks(false);
    });
    
    // 4. Manual Borrow Transaction Form
    document.getElementById('new-borrow-action-btn').addEventListener('click', () => {
        document.getElementById('borrow-form').reset();
        openModal('borrow-modal');
    });
    
    document.getElementById('borrow-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const userId = parseInt(document.getElementById('borrow-user-id').value);
        const isbn = document.getElementById('borrow-isbn').value;
        
        try {
            await apiFetch('/borrow', {
                method: 'POST',
                body: { user_id: userId, isbn }
            });
            showToast("Kitap ödünç kaydı manuel olarak oluşturuldu.");
            closeModal('borrow-modal');
            fetchManageBorrows();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });
    
    // Close Modals handler
    document.querySelectorAll('.close-modal-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const modalId = btn.dataset.modal;
            if (modalId) closeModal(modalId);
        });
    });
});
