# SevaSetu – Home Services Marketplace

Full-stack project: **Frontend** (HTML/CSS/JS) + **Backend** (Node.js, Express) + **Database** (MongoDB).

## Folder structure
```
SevaSetu/
├── package.json     dependencies & scripts
├── db.js            database tables + seed data (MongoDB)
├── server.js        backend REST API (auth, providers, bookings, admin)
└── public/          frontend
    ├── index.html
    ├── style.css
    └── app.js
```

## Run in VS Code
1. Install Node.js (LTS) from nodejs.org
2. Install MongoDB Community Server and make sure it is running (or create a free MongoDB Atlas cluster)
3. VS Code: File → Open Folder → `SevaSetu`
4. Terminal → New Terminal, then:
   ```
   npm install
   npm start
   ```
5. Open http://localhost:3000

The `sevasetu` database, collections, indexes and seed data are created automatically on first run.

Configuration (environment variables, all optional):
- `MONGODB_URI` – default `mongodb://127.0.0.1:27017` (use your Atlas string for cloud)
- `MONGODB_DB` – default `sevasetu`
- `JWT_SECRET`, `PORT`

## Roles
- **Customer** – register, search providers, book, cancel
- **Service Provider** – register, accept / reject / complete jobs
- **Admin** – email `admin@sevasetu.in`, password `Password@123` (change in db.js)

## API
| Method | Route | Who |
|---|---|---|
| POST | /api/register, /api/login | public |
| GET | /api/categories, /api/cities, /api/providers | public |
| POST | /api/bookings | customer |
| GET | /api/bookings | logged in |
| PATCH | /api/bookings/:id/status | customer / provider |
| GET | /api/admin/stats, /api/admin/providers | admin |
| PATCH | /api/admin/providers/:id/verify | admin |
