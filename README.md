# Arc3D — 3D Project Marketplace & Workspace

**Arc3D** is a full-stack 3D project marketplace and collaborative workspace built with **HTML/CSS/JavaScript**, **Three.js**, **Python Flask**, and **MySQL**. It connects **Clients** with **3D Specialists (Developers)** across the full project lifecycle—from specialist discovery and reference sharing to interactive browser-based 3D model inspection, delivery checklists, escrow-backed payments, and client ratings.

---

## ✨ Key Features

### 🔐 Same-Webpage Authentication & Role Routing

- **In-Page Auth Modal** (`js/api.js`): Sign in or create a Client / Developer account directly on the webpage you are viewing without navigating away to a separate login page (with `signin.html` retained as a direct fallback).
- **Session-Backed Roles**: Flask filesystem sessions (`Flask-Session`) protect Client, Developer, and Admin APIs and route users to their respective workspaces.

### 👤 Client Workspace

- **Find a Developer** (`find-developer.html`): Browse, search, and filter 3D specialists by discipline (*Architectural*, *Interior*, *Product*, *Animation*), ratings, review counts, availability, and hourly rates.
- **5-Step Guided Project Flow**:
  1. **Developer Selection** (`find-developer.html`) — Pick a specialist for the brief.
  2. **Project Brief** (`project-description.html`) — Create or update scope, category, visual style, deadline, and budget range.
  3. **Resources** (`share-resources.html`) — Upload reference drawings, PDFs, images, and 3D source files.
  4. **3D Viewer** (`client/viewer.html`) — Inspect delivered `.glb`, `.gltf`, and `.obj` models in an interactive **Three.js** viewer (orbit, wireframe, auto-rotate, grid toggle, camera reset, download).
  5. **Payment** (`payment.html`) — Review order summary with 18% GST and fund project escrow (UPI / Card / Net Banking).
- **My Projects & Ratings** (`client/my-project.html`, `client/viewer.html`): View the live **Developer Deliverable Checklist**, rate developers (**1–5 stars** + written review), and approve delivery to mark projects complete and release escrow.
- **Payment History** (`client-payment-history.html`): Filter transactions by status or date range (All time / Last 30 days / Last 90 days) and **export to CSV**.

### 🛠️ Developer Workspace

- **Project Requests** (`project-requests.html`): Review incoming client briefs, filter by status (*Pending*, *Accepted*, *Declined*), accept or decline requests, view overall **client rating**, and toggle **availability**.
- **Project Description** (`developer-project-description.html`): Inspect deliverables, download client reference files, update the delivery checklist, and view client feedback.
- **My Projects & 3D Upload Viewer** (`developer/my-project.html`, `developer/viewer.html`, `upload-project.html`): Preview local or uploaded 3D models in Three.js, upload versioned `.glb`/`.gltf`/`.obj` deliverables, update the **Developer Checklist** (*3D model exported*, *Renders & textures verified*, *Ready for client review*) synced to the client side, and review **client ratings & comments**.
- **Earnings & Payout History** (`developer-payment-history.html`): Track released payouts vs. funds awaiting client approval, filter by status or date range, and **export payouts to CSV**.

### 🛡️ Admin Console

- **Clients, Developers & Projects** (`admin/clients.html`, `admin/client-details.html`, `admin/developers.html`, `admin/developer-details.html`, `admin/projects.html`): Monitor active users, project stages, ratings, invoices, payouts, and export CSV reports.

---

## 🗂️ Project Structure

```text
Arc-3D/
├── index.html                          # Landing page & in-page auth trigger
├── signin.html                         # Direct sign-in / registration fallback page
├── find-developer.html                 # Step 1: Browse & select 3D developers
├── project-description.html            # Step 2: Create or edit project brief
├── share-resources.html                # Step 3: Upload client reference files
├── payment.html                        # Step 5: Checkout & order summary (with GST)
├── client-payment-history.html         # Client transactions, filters & CSV export
├── project-requests.html               # Developer incoming requests, rating & availability
├── developer-project-description.html  # Developer brief review, files & checklist
├── upload-project.html                 # Developer file upload workflow
├── developer-payment-history.html      # Developer payouts, filters & CSV export
├── css/
│   └── style.css                       # Shared theme & component styles
├── js/
│   ├── api.js                          # API client, session header & same-page auth modal
│   ├── app.js                          # Shared filter pills, search & UI helpers
│   └── viewer3d.js                     # Three.js interactive 3D model viewer
├── assets/                             # Preview images & media
├── client/
│   ├── my-project.html                 # Client projects, checklist view & rating modal
│   └── viewer.html                     # Step 4: Client 3D viewer, checklist & rating
├── developer/
│   ├── my-project.html                 # Developer projects, checklist, reviews & availability
│   └── viewer.html                     # Developer 3D upload, preview & checklist
├── admin/
│   ├── clients.html                    # Admin client directory
│   ├── client-details.html             # Admin single client profile
│   ├── developers.html                 # Admin developer directory
│   ├── developer-details.html          # Admin single developer profile
│   └── projects.html                   # Admin project & payment ledger
├── backend/
│   ├── app.py                          # Flask app, CORS, session & auto-migration
│   ├── config.py                       # Database & session configuration (.env)
│   ├── database.py                     # SQLAlchemy instance
│   ├── models.py                       # User, DeveloperProfile, Project, Review, Payment, etc.
│   ├── requirements.txt                # Python dependencies
│   └── routes/
│       ├── auth.py                     # /api/auth/* (register, login, logout, me)
│       ├── client.py                   # /api/client/* (developers, projects, ratings, payments)
│       ├── developer.py                # /api/developer/* (projects, requests, checklist, reviews, availability)
│       ├── admin.py                    # /api/admin/* (overview, clients, developers, projects, payments)
│       └── storage_payments.py         # /api/projects/*/files, models upload & /api/payments/*
├── backend/                          # Python Flask API, models & MySQL setup
├── run_arc3d.bat                       # One-click Windows launcher (DB setup + Flask + Chrome)
└── README.md                           # Project documentation
```

---

## 🔌 Backend API Endpoints

| Role | Method | Endpoint | Description |
| :--- | :--- | :--- | :--- |
| **Auth** | `POST` | `/api/auth/register` | Register a Client or Developer account |
| **Auth** | `POST` | `/api/auth/login` | Sign in and start a Flask session |
| **Auth** | `POST` | `/api/auth/logout` | Clear active session |
| **Auth** | `GET` | `/api/auth/me` | Fetch currently authenticated user |
| **Client** | `GET` | `/api/client/developers` | List active 3D developers with ratings & review counts |
| **Client** | `GET` / `POST` | `/api/client/projects` | List client projects or create a new brief |
| **Client** | `GET` / `PUT` | `/api/client/projects/:id` | Get or update a project brief |
| **Client** | `POST` | `/api/client/projects/:id/rating` | Submit/update 1–5 star rating, review & optional completion |
| **Client** | `GET` | `/api/client/payments` | Fetch client payment history |
| **Developer** | `GET` / `POST` | `/api/developer/requests` | List or submit project requests |
| **Developer** | `POST` | `/api/developer/requests/:id/respond` | Accept or decline a project request |
| **Developer** | `GET` | `/api/developer/projects` | List assigned projects with checklists & client ratings |
| **Developer** | `GET` | `/api/developer/projects/:id` | Get single assigned project details |
| **Developer** | `PATCH` | `/api/developer/projects/:id/status` | Update project status |
| **Developer** | `PATCH` | `/api/developer/projects/:id/checklist` | Update developer deliverable checklist |
| **Developer** | `GET` / `PATCH` | `/api/developer/availability` | Get or toggle developer availability |
| **Developer** | `GET` | `/api/developer/reviews` | Fetch average rating and client reviews |
| **Developer** | `GET` | `/api/developer/payments` | Fetch developer payout history |
| **Files & 3D** | `POST` | `/api/projects/:id/upload-url` | Request upload URL (local or S3) for reference files |
| **Files & 3D** | `POST` | `/api/projects/:id/models/upload` | Upload `.glb`, `.gltf`, or `.obj` 3D deliverable |
| **Files & 3D** | `GET` | `/api/projects/:id/files` | List confirmed project files & 3D models |
| **Files & 3D** | `GET` | `/api/projects/:id/files/:fileId/view` | Stream 3D model for Three.js viewer |
| **Files & 3D** | `GET` | `/api/projects/:id/files/:fileId/download-url` | Download project file |
| **Payments** | `POST` | `/api/payments/create-order` | Create / fund escrow payment order |
| **Payments** | `POST` | `/api/payments/webhook` | Payment gateway webhook handler |
| **Admin** | `GET` | `/api/admin/overview` | Platform user, project & payment summary |
| **Admin** | `GET` | `/api/admin/clients` / `/:id` | Client directory & details |
| **Admin** | `GET` | `/api/admin/developers` / `/:id` | Developer directory & details |
| **Admin** | `GET` | `/api/admin/projects` | All marketplace projects & payment status |
| **Health** | `GET` | `/api/health/db` | Verify MySQL connection |

---

## 🚀 Getting Started

1. **Clone the repository**

   ```bash
   git clone https://github.com/<your-username>/Arc-3D.git
   cd Arc-3D
   ```

2. **Quick Start on Windows (One-Click Launcher)**

   - Ensure **MySQL Server** is running (uses password `root`, or falls back to blank `""` if `root` is not set, and automatically creates `arc3d_db` and all tables if missing).
   - Double-click **`run_arc3d.bat`** (or run it from terminal). It verifies/creates the database via `backend/database.py`, starts Flask on `http://127.0.0.1:5000/`, and opens Google Chrome automatically.

3. **Manual Backend Setup (Optional)**

   - Ensure MySQL is running (`backend/database.py` & `backend/config.py` automatically try password `root`, then blank `""`, and create `arc3d_db` if it does not exist).
   - Activate the virtual environment and install dependencies if needed:

     ```bash
     cd backend
     venv\Scripts\activate
     pip install -r requirements.txt
     ```

4. **Run the Flask server manually**

   ```bash
   python app.py
   ```

   - Tables and required columns are created automatically on startup (`_ensure_schema()`).
   - Open **`http://127.0.0.1:5000/`** in your browser.

---

## 🛣️ Supported Formats

- **Reference Uploads:** `PDF`, `DWG`, `DXF`, `SKP`, `PNG`, `JPG`, `JPEG`, `BLEND`, `FBX`, `ZIP`, `GLB`, `GLTF`, `OBJ` (up to 250 MB).
- **Interactive 3D Viewer:** `GLB`, `GLTF`, and `OBJ` rendered directly in the browser with Three.js.
