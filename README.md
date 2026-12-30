<div align="center">

---

## 📖 About the Project

**Arc3D** is a full-stack 3D project marketplace and workspace that connects **Clients** with **3D Specialists (Developers)**. From architectural visualization and interior design to product rendering and animated walkthroughs, Arc3D streamlines the entire lifecycle—from finding a developer to escrow-backed milestone payments and browser-based 3D model reviews.

---

## ✨ Key Features

### 👤 Client Workspace

- **Find a Developer** (`find-developer.html`): Browse and filter 3D specialists by discipline (*Architectural*, *Interior*, *Product*, *Animation*), ratings, and hourly rates.
- **5-Step Guided Project Flow**:
  1. **Developer Selection** — Pick a specialist for the brief.
  2. **Project Brief** (`project-description.html`) — Define scope, visual style, model type, deadline, and budget range.
  3. **Resources** (`share-resources.html`) — Upload drawings, floor plans, and reference images.
  4. **3D Viewer** (`client/viewer.html`) — Preview supported GLB/GLTF models directly in the browser.
  5. **Payment** (`payment.html`) — Order summary with GST calculation and payment method selection (UPI / Card / Net Banking).
- **Payment History** (`client-payment-history.html`): Track paid invoices, pending amounts, filter by transaction status, and **export transactions to CSV**.

### 🛠️ Developer Workspace

- **Project Requests** (`project-requests.html`): Review incoming client briefs, filter by status (*Pending*, *Accepted*, *Declined*), and accept or decline requests.
- **Project Description** (`developer-project-description.html`): Inspect detailed deliverables, download client reference files, and view estimated payouts.
- **Earnings & Payout History** (`developer-payment-history.html`): Monitor released payouts, track funds awaiting client approval, and **export payout statements to CSV**.

### 🌐 Landing Page & Services

- Modern landing page (`index.html`) highlighting core services (**3D modelling**, **Product & architectural renders**, **Walkthroughs**), workflow steps, **Standard** & **Urgent** turnaround packages, and FAQs.

---

## 🗂️ Project Structure

```text
ARC-3D/
├── index.html                          # Landing page & overview
├── find-developer.html                 # Step 1: Browse & select 3D developers
├── project-description.html            # Step 2: Create or edit project brief
├── payment.html                        # Step 5: Checkout & order summary (with GST)
├── client-payment-history.html         # Client transactions & CSV export
├── project-requests.html               # Developer incoming requests dashboard
├── developer-project-description.html  # Developer brief review & file downloads
├── developer-payment-history.html      # Developer payouts & CSV export
├── css/                                # Stylesheets (style.css)
├── js/                                 # Frontend logic & API client (app.js, api.js)
├── assets/                             # Preview images & media
├── client/                             # Client workspace pages (my-project, viewer)
├── developer/                          # Developer workspace pages (my-project, viewer)
├── admin/                              # Admin console pages
├── .gitignore                          # Ignores figma/ and local files
└── README.md                           # Project documentation
```

---

## 🔌 Backend API Endpoints Used

The frontend communicates with a REST API backed by **MySQL** using `js/api.js`:

| Role                | Method             | Endpoint                                | Description                      |
| :------------------ | :----------------- | :-------------------------------------- | :------------------------------- |
| **Client**    | `GET`            | `/api/client/developers`              | Fetch available 3D developers    |
| **Client**    | `POST` / `PUT` | `/api/client/projects`                | Create or update a project brief |
| **Client**    | `GET`            | `/api/client/projects/:id`            | Get single project details       |
| **Client**    | `GET`            | `/api/client/payments`                | Fetch client payment history     |
| **Payments**  | `POST`           | `/api/payments/create-order`          | Initiate project payment order   |
| **Developer** | `GET`            | `/api/developer/requests`             | List incoming project requests   |
| **Developer** | `POST`           | `/api/developer/requests/:id/respond` | Accept or decline a request      |
| **Developer** | `GET`            | `/api/developer/projects`             | List assigned projects           |
| **Developer** | `GET`            | `/api/developer/projects/:id`         | Get developer project details    |
| **Developer** | `GET`            | `/api/developer/payments`             | Fetch developer payout history   |
| **Shared**    | `GET`            | `/api/projects/:id/files`             | Fetch project reference files    |

---

## 🚀 Getting Started

1. **Clone the repository**

   ```bash
   git clone https://github.com/<your-username>/Arc-3D.git
   cd Arc-3D
   ```
2. **Start the backend server & MySQL database**

   - Ensure your backend API is running and accessible from `API_BASE` configured in `js/api.js`.
   - Load your MySQL schema with tables for users, developers, projects, requests, files, and payments.
3. **Run the frontend**

   - Open `index.html` using a local development server (such as **VS Code Live Server** or `npx serve .`) so ES module imports (`type="module"`) work properly.

---

## 🛣️ Supported Formats

- **Reference Uploads:** Drawings (PDF), reference images (JPG/PNG), and source briefs.
- **3D Deliverables:** `GLB`, `GLTF` (browser preview supported), `OBJ`, and `FBX`.

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

1. Fork the repository.
2. Create a feature branch (`git checkout -b feature/your-feature`).
3. Commit your changes (`git commit -m "Add your feature"`).
4. Push to the branch (`git push origin feature/your-feature`).
5. Open a Pull Request.

---

<div align="center">
