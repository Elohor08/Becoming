# Becoming landing page — React + Tailwind CSS

A responsive landing page for Becoming, built with React, Vite, Tailwind CSS, and Lucide icons.

## Run locally

1. Install Node.js (if you have not already).
2. Open this project folder in VS Code.
3. Open a terminal in the project folder and run:

```bash
npm install
npm run dev
```

4. Open the local URL Vite prints in the terminal (usually `http://localhost:5173`).

## Build for production

```bash
npm run build
npm run preview
```

## Important notes

- The hero includes a miniature interactive habit-sheet preview. Click the small cells to toggle check-ins and see the progress percentage update.
- The `/signup` and `/login` links are placeholders. Connect them to your actual authentication pages.
- The journal and landscape images load from Unsplash, so an internet connection is needed to display them.
- The habit sheet is a visual preview for the landing page; its check-ins are not saved to a backend.
- This starter uses Tailwind CSS 3. If you are adding it to an existing app with a different Tailwind version, merge the components and styles into your current setup rather than replacing your project configuration blindly.
