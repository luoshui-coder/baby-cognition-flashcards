# Repository Guidelines

## Project Structure & Module Organization

This repository is a Next.js 15 toddler flashcard app. Main routes live in `app/`, with `app/page.tsx` rendering the flashcard experience and `app/globals.css` holding global styles. Reusable UI belongs in `components/`, shared helpers in `lib/`, hooks in `hooks/`, and card content in `data/cards.ts`.

Static images are stored in `public/images/`. File names follow the category/index pattern, for example `01_01_挖掘机.png` or `05_10_数字10.png`. Add the image file first, then reference it from `data/cards.ts` as `/images/<filename>`.

## Build, Test, and Development Commands

- `npm install`: install dependencies from `package-lock.json`.
- `npm run dev`: start the local Next.js development server.
- `npm run build`: create a production build with strict TypeScript checks.
- `npm run start`: serve the production build after `npm run build`.
- `npm run lint`: run ESLint across the repository.
- `npm run clean`: run `next clean` to clear Next.js build artifacts.

## Coding Style & Naming Conventions

Use TypeScript and React function components. Keep component files in PascalCase, such as `FlashcardApp.tsx`; hooks should use `use-*` or `useXxx` names. Prefer path aliases like `@/components/FlashcardApp`. Follow the existing style: two-space indentation in JSX/TSX, single quotes in app code, and concise object literals for card data.

Use Tailwind utility classes for visual styling and keep shared class merging in `lib/utils.ts` when needed.

## Testing Guidelines

No dedicated test framework is configured. Treat `npm run lint` and `npm run build` as required validation. For UI or data updates, also run `npm run dev` and verify that affected cards show the expected image and label.

## Commit & Pull Request Guidelines

The current history only contains `Initial commit`, so keep commits simple and imperative, for example `Add nature flashcards` or `Fix mobile card layout`. Pull requests should include a short summary, validation commands, and screenshots for visible UI changes. Mention changed card categories or image additions.

## Agent-Specific Instructions

Respond to 洛水 in Chinese. Do not batch-delete files or directories. Never use `rm -rf`, `rm -r`, `rm -R`, `find . -delete`, or `find . -exec rm {} \;`. If deletion is necessary, remove only one explicit file path at a time. Stop and ask before deleting directories or multiple files.
