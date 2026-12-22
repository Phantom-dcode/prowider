# 🚀 Prowider – Lead Generation & Automatic Distribution System

\<p align="center">
&#x20; \<strong>A smart, automated lead management platform that distributes customer enquiries fairly among service providers.\</strong>
\</p>


\<p align="center">
&#x20; \<a href="[https://prowider-rouge.vercel.app/](https://prowider-rouge.vercel.app/)">\<strong>🌐 Live Demo
\</strong>\</a>
&#x20; \&nbsp; • \&nbsp;
&#x20; \<a href="[https://github.com/Phantom-dcode/prowider](https://github.com/Phantom-dcode/prowider)">\<strong>💻 GitHub Repository\</strong>\</a>
\</p>

\<p align="center">
&#x20; ![Next.js]\([https://img.shields.io/badge/Next.js-16-black?logo=next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js))
&#x20; ![TypeScript]\([https://img.shields.io/badge/TypeScript-Blue?logo=typescript&logoColor=white](https://img.shields.io/badge/TypeScript-Blue?logo=typescript\&logoColor=white))
&#x20; ![PostgreSQL]\([https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql&logoColor=white](https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql\&logoColor=white))
&#x20; ![Prisma]\([https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma))
&#x20; ![Tailwind CSS]\([https://img.shields.io/badge/Tailwind_CSS-Styling-06B6D4?logo=tailwindcss&logoColor=white](https://img.shields.io/badge/Tailwind_CSS-Styling-06B6D4?logo=tailwindcss\&logoColor=white))
&#x20; ![Vercel]\([https://img.shields.io/badge/Deployed_on-Vercel-black?logo=vercel](https://img.shields.io/badge/Deployed_on-Vercel-black?logo=vercel))
\</p>

---

## 🌟 Overview

**Prowider** is a full-stack lead generation and automatic distribution platform designed to simplify how customer enquiries are collected, managed, and assigned to service providers.

Customers can submit service requests through a public enquiry form without creating an account. The system automatically distributes each eligible lead to the appropriate providers based on predefined business rules, provider availability, monthly quotas, and fair rotation.

The platform also provides a centralized dashboard to monitor leads, provider assignments, and distribution activity.

## ✨ Key Features

- **Public Enquiry Form** – Customers can submit service requests without registration.
- **Automated Lead Distribution** – Automatically assigns leads to the required providers.
- **Fair Rotation System** – Distributes leads fairly across eligible providers.
- **Mandatory Provider Rules** – Supports predefined mandatory provider assignments.
- **Monthly Lead Quotas** – Prevents providers from exceeding their allocation limits.
- **Provider Availability** – Excludes inactive providers from new assignments.
- **Duplicate Prevention** – Prevents duplicate enquiries for the same mobile number and service.
- **Centralized Dashboard** – Monitor leads, providers, and assignments.
- **Payment Webhook Handling** – Includes secure webhook verification and idempotency handling.
- **Notification Handling** – Supports notification failure handling and retries.
- **Testing Utilities** – Includes protected test tools for validating system behaviour.
- **Database Persistence** – Stores application data in PostgreSQL.

## 🧠 Lead Distribution Logic

Prowider follows predefined distribution rules to ensure fair and controlled lead allocation.

| Service   | Distribution Rules                                             |
| --------- | -------------------------------------------------------------- |
| Service 1 | P1 (Mandatory) + 2 providers from P2, P3, P4                   |
| Service 2 | P5 (Mandatory) + 2 providers from P6, P7, P8                   |
| Service 3 | P1 and P4 (Mandatory) + 1 provider from P2, P3, P5, P6, P7, P8 |

**Distribution principles:**

- Exactly 3 providers per successful allocation.
- Mandatory providers must be included.
- Inactive providers are excluded.
- Monthly quota limits are respected.
- Fair rotation is maintained across eligible providers.
- Allocation remains pending if all required assignments cannot be completed.

## 🛠️ Tech Stack

| Category         | Technologies               |
| ---------------- | -------------------------- |
| Frontend         | Next.js, React, TypeScript |
| Styling          | Tailwind CSS               |
| Backend          | Next.js Server-side APIs   |
| Database         | PostgreSQL                 |
| ORM              | Prisma                     |
| Validation       | Zod                        |
| Testing          | Vitest                     |
| Deployment       | Vercel                     |
| Database Hosting | Neon                       |

## 🏗️ System Architecture

```text
             CUSTOMER
                 |
                 v
        PUBLIC ENQUIRY FORM
                 |
                 v
          VALIDATION LAYER
                 |
                 v
         LEAD MANAGEMENT
                 |
                 v
       DISTRIBUTION ENGINE
                 |
        +--------+--------+
        |        |        |
        v        v        v
      P1-P4    P5-P8   QUOTA &
       RULES    RULES   ROTATION
        |        |        |
        +--------+--------+
                 |
                 v
        POSTGRESQL DATABASE
                 |
                 v
       PROVIDER DASHBOARD
```

## 📂 Project Structure

```text
prowider/
├── prisma/
│   └── schema.prisma
├── scripts/
│   ├── migrate.ts
│   └── ...
├── src/
│   ├── app/
│   ├── components/
│   ├── lib/
│   └── services/
├── tests/
├── public/
├── package.json
├── tsconfig.json
└── README.md
```

## ⚙️ Getting Started

### Prerequisites

- Node.js
- npm
- PostgreSQL

### 1. Clone the repository

```bash
git clone https://github.com/Phantom-dcode/prowider.git
cd prowider
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file in the project root.

```env
DATABASE_URL="your_postgresql_connection_url"
DIRECT_URL="your_direct_database_connection_url"

ADMIN_EMAIL="your_admin_email"
ADMIN_PASSWORD="your_secure_password"

SESSION_SECRET="your_session_secret"
WEBHOOK_SECRET="your_webhook_secret"

APP_URL="http://localhost:3000"
```

Use your own database credentials and secure secrets. Never commit `.env` to GitHub.

### 4. Run database migrations and seed data

```bash
npm run db:migrate
npm run db:seed
```

### 5. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## 🧪 Testing

Run the test suite:

```bash
npm test
```

The project includes tests covering:

- Lead distribution rules
- Provider rotation and quotas
- Duplicate enquiry prevention
- Payment processing
- Authentication
- Notification handling

## 🌐 Live Deployment

\<p align="center">   \<a href="[https://prowider-rouge.vercel.app/](https://prowider-rouge.vercel.app/)">     \<strong>🚀 Explore Prowider – Live Application\</strong>   \</a> \</p>

**Deployment Platform:** Vercel
**Database Hosting:** Neon PostgreSQL

## 👨‍💻 Author

**Logesh Kumar**

- GitHub: [@Phantom-dcode](https://github.com/Phantom-dcode)
- LinkedIn: [Connect on LinkedIn](https://www.linkedin.com/in/logesh-kumar-7a2a2535b/)

---

\<p align="center">
&#x20; \<strong>Built with ❤️ to make lead distribution smarter, fairer, and more efficient.\</strong>
\</p>
