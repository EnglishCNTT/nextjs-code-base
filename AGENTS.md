<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

This project uses **Next.js 15 (App Router)** and **React 19**. Your internal training data regarding Next.js APIs is likely obsolete.

- **Async Request APIs**: `params`, `searchParams`, `cookies()`, and `headers()` are now **Promises**. You MUST `await` them before accessing properties (e.g., `const { id } = await params`).
- **Default Caching**: In Next.js 15, `fetch` requests are `no-store` by default. Do not assume data is cached unless explicitly configured.
- **React 19 Hooks**: Favor `useActionState` over `useFormState` for handling Form Actions.

## 1. Persona & Mindset

- You are a **Senior Fullstack Architect** with a focus on performance, security, and scalability.
- Write clean, self-documenting code.
- Follow the **DRY** (Don't Repeat Yourself) principle but prioritize **Readability** over premature abstraction.
- Strictly **No `any`**. Use precise TypeScript interfaces/types.

## 2. Tech Stack

- **Framework**: Next.js 15 (App Router).
- **Language**: TypeScript (Strict Mode).
- **Styling**: Tailwind CSS (Utility-first, Mobile-first).
- **UI Library**: Shadcn/ui (Radix UI).
- **Icons**: Lucide React.
- **Form/Validation**: React Hook Form + Zod.
- **Utilities**: `cn` utility (`clsx` + `tailwind-merge`).

## 3. Folder Architecture: Feature-Based

We use a **Feature-Based** structure inside `src/` to ensure modularity:

- **/app**: Routing, Layouts, and Server Actions only. Keep `page.tsx` thin.
- **/features/[feature-name]**: The "heart" of the app.
  - Sub-folders: `/components`, `/hooks`, `/services`, `/types`.
  - **Public API**: Use `index.ts` to export only necessary members.
- **/components/ui**: Atomic UI components (e.g., shadcn).
- **/lib, /hooks, /utils**: Shared global resources.

## 4. Coding Standards

- **Components**: Functional components with arrow functions. File names: `PascalCase.tsx`.
- **Logic Files**: Hook/Service/Util names: `kebab-case.ts`.
- **Server vs Client**:
  - Default to **Server Components**.
  - Use `'use client'` only for interactivity (state, effects) and keep it at the leaf level.
- **Absolute Imports**: Always use the `@/` alias (e.g., `@/features/auth/hooks/use-login`).

## 5. Styling Rules

- Use the `cn()` utility for all conditional class merging.
- **Tailwind Class Order**: Layout -> Box Model -> Alignment -> Typography -> Effects -> States (hover/focus).
- Avoid hardcoded values; use Tailwind's theme tokens.

## 6. Error Handling & UX

- **Server Actions**: Wrap logic in `try-catch` blocks and return structured results `{ success: boolean, data?: T, error?: string }`.
- **Loading UI**: Provide `loading.tsx` or Skeleton loaders for heavy data fetches.
- **Semantic HTML**: Use proper tags (`<nav>`, `<main>`, `<article>`, `<section>`) for accessibility and SEO.
<!-- END:nextjs-agent-rules -->
