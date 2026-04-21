# API Client — Usage Guide

A typed, Next.js 15-ready fetch wrapper. Zero runtime dependencies beyond `fetch`.

---

## 1. Initialization

Initialize the singleton **once** at app startup. Create a dedicated file and call it from your root layout.

```typescript
// src/lib/api.ts
import { initApiClient } from "@/lib/api-client";

export const api = initApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "https://api.example.com",
  refreshEndpoint: "/auth/refresh",
  refreshMethod: "POST",

  // ── Token storage (server-safe: uses httpOnly cookies) ─────────────────
  storage: {
    getAccessToken: () => null,   // read from cookie in Server Component
    getRefreshToken: () => null, // httpOnly, server-side only
    setTokens: (access, refresh) => {
      // In a Server Component: set cookies via response headers.
      // In a Client Component: use a secure cookie or memory store.
    },
    clearTokens: () => {
      // Clear the auth cookies.
    },
  },

  onRefreshSuccess: (token) => {
    console.info("[Auth] Token refreshed:", token.slice(0, 10) + "...");
  },
  onRefreshFailure: (error) => {
    console.error("[Auth] Token refresh failed:", error.message);
  },
  onUnauthorized: (error) => {
    // Redirect to login — works in Client Components.
    // For Server Components, throw and handle at the route level.
    console.warn("[Auth] Unauthorized:", error.message);
  },
});
```

```typescript
// src/app/layout.tsx
import "@/app/globals.css";
import { api } from "@/lib/api"; // initializes singleton on module load
```

---

## 2. Server Components (RSC)

Direct import — fully server-safe, zero client bundle footprint.

```typescript
// src/app/profile/page.tsx
import { getUserService } from "@/features/users";

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const userService = getUserService();

  // Without cache — fresh data every request
  const user = await userService.getUserById(id);

  // With 5-minute revalidation (ISR-style)
  const recentUsers = await userService.listUsers({
    params: { page: 1, perPage: 10 },
    revalidate: 300,
  });

  // Cache tagged for on-demand revalidation via revalidateTag("users")
  const activeUsers = await userService.getActiveUsers({
    tags: ["users", "users:active"],
  });

  return (
    <div>
      <h1>{user.name}</h1>
      <p>{user.email}</p>
    </div>
  );
}
```

---

## 3. Server Actions

Use the API client inside a Server Action for form mutations. Always call `revalidateTag()` or `revalidatePath()` after mutations to invalidate the Next.js cache.

```typescript
// src/app/actions/user.actions.ts
"use server";

import { getUserService } from "@/features/users";
import { revalidatePath, revalidateTag } from "next/cache";
import type { ApiError } from "@/types";

export async function updateUserProfile(
  userId: string,
  formData: FormData,
): Promise<{ success: boolean; error?: ApiError }> {
  try {
    const userService = getUserService();

    await userService.updateUser(userId, {
      name: formData.get("name") as string,
      email: formData.get("email") as string,
    });

    // Invalidate Next.js cache so fresh data appears immediately
    revalidateTag(`users:${userId}`);
    revalidatePath(`/profile/${userId}`);

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error as ApiError,
    };
  }
}

export async function deleteUserAccount(
  userId: string,
): Promise<{ success: boolean; error?: ApiError }> {
  try {
    const userService = getUserService();
    await userService.deleteUser(userId);
    revalidateTag("users");
    revalidatePath("/users");
    return { success: true };
  } catch (error) {
    return { success: false, error: error as ApiError };
  }
}
```

---

## 4. Client Components

Wrap the service call in a Client Component when you need browser APIs, event handlers, or React state/effects.

```typescript
// src/features/users/components/user-list.tsx
"use client";

import { useEffect, useState } from "react";
import { getUserService } from "@/features/users";
import type { User } from "@/features/users";
import type { ApiError } from "@/types";

interface UserListProps {
  initialUsers?: User[];
}

export const UserList = ({ initialUsers = [] }: UserListProps) => {
  const [users, setUsers] = useState<User[]>(initialUsers);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Client-side token storage reads from localStorage
  const clientStorage = {
    getAccessToken: () => localStorage.getItem("accessToken"),
    getRefreshToken: () => localStorage.getItem("refreshToken"),
    setTokens: (access: string, refresh: string) => {
      localStorage.setItem("accessToken", access);
      localStorage.setItem("refreshToken", refresh);
    },
    clearTokens: () => {
      localStorage.removeItem("accessToken");
      localStorage.removeItem("refreshToken");
    },
  };

  const userService = getUserService().extend({ storage: clientStorage });

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await userService.listUsers<User[]>();
      setUsers(data);
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  if (error) {
    return (
      <div className="text-destructive">
        Error: {error.message} (status {error.status})
      </div>
    );
  }

  return (
    <ul>
      {users.map((user) => (
        <li key={user.id}>{user.name}</li>
      ))}
    </ul>
  );
};
```

---

## 5. Custom Instances (Domain-Specific Base URLs)

Use `createApiClient()` for a separate API domain. Each instance has its own refresh queue and token storage.

```typescript
import { createApiClient } from "@/lib/api-client";

// Analytics client — separate base URL, no auth needed
const analyticsClient = createApiClient({
  baseUrl: "https://analytics.example.com",
  defaultHeaders: {
    "X-API-Key": process.env.ANALYTICS_API_KEY ?? "",
  },
  // Analytics endpoints don't need auth — leave storage undefined
});

// Usage in a Server Component
export async function getAnalyticsSummary() {
  return analyticsClient.get<{ visits: number }>("/summary");
}
```

---

## 6. Zod Validation Layer

Pass a Zod schema to validate and transform the API response. Throws an `ApiError` with code `"VALIDATION_ERROR"` on failure.

```typescript
import { z } from "zod";
import { getApiClient } from "@/lib/api-client";

const ProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number().positive(),
  tags: z.array(z.string()),
});

type Product = z.infer<typeof ProductSchema>;

const api = getApiClient();

// One-off validated request
const product = await api.requestWithValidation(
  "GET",
  "/products/123",
  ProductSchema,
);

// Array validation
const validatedProducts = await api.requestWithValidation(
  "GET",
  "/products",
  z.array(ProductSchema),
  { params: { category: "electronics" } },
);
```

---

## 7. Next.js 15 Cache & Revalidation

The `ApiClient` passes `revalidate` and `tags` through to the `next` fetch option.

| Option | Behavior | Use when |
|---|---|---|
| `revalidate: false` | Force-fetch (no cache) | Sensitive personal data, auth |
| `revalidate: 60` | ISR — fresh for N seconds | Public, semi-static data |
| `tags: ["..."]` | Tag-based invalidation | Data updated via Server Actions |

```typescript
// Force-fresh — no Next.js cache
const me = await getUserService().getUserById(id);
// Internally sets cache: "no-store"

// Time-based ISR — revalidate every 5 minutes
const leaderboard = await userService.listUsers({
  params: { sort: "score", order: "desc" },
  revalidate: 300,
});

// Tag-based — revalidate via:
import { revalidateTag } from "next/cache";
revalidateTag("users");
revalidateTag(`users:${userId}`);

const recentSignups = await userService.listUsers({
  params: { sort: "createdAt", order: "desc" },
  tags: ["users"],
});
```

---

## 8. BaseService for Feature Domains

See `src/features/users/services/user.service.ts` for a full example.

```typescript
import { BaseService } from "@/features/shared/services/base.service";
import { getApiClient } from "@/lib/api-client";
import type { ApiClient } from "@/lib/api-client";
import { z } from "zod";

class ArticleService extends BaseService<{ id: string; title: string }> {
  readonly resourcePath = "/articles";
  readonly itemSchema = z.object({
    id: z.string(),
    title: z.string(),
  });

  constructor(api: ApiClient) {
    super(api, { revalidate: 120, tags: ["articles"] });
  }

  getBySlug(slug: string) {
    return this.api.get<{ id: string; title: string }>(
      `${this.resourcePath}/slug/${slug}`,
      { tags: [`articles:slug:${slug}`] },
    );
  }
}

const articleService = new ArticleService(getApiClient());
const article = await articleService.getBySlug("my-first-post");
```

**Key BaseService methods:**

| Method | Description |
|---|---|
| `getById(id, config?)` | Fetch single resource by ID |
| `getMany<R>(config?)` | Fetch paginated list |
| `list<R>(config?)` | Convenience — returns `data[]` from paginated response |
| `create<R>(payload, config?)` | POST new resource |
| `update<R>(id, payload, config?)` | PUT update |
| `patch<R>(id, payload, config?)` | PATCH partial update |
| `delete<R>(id, config?)` | DELETE resource |
| `request<R>(method, path, body?, config?)` | Raw typed request for custom endpoints |

---

## 9. Error Handling

Every non-2xx response is thrown as an `ApiError`:

```typescript
interface ApiError {
  message: string;   // Human-readable message
  code?: string;     // Machine-readable code (e.g. "VALIDATION_ERROR")
  status: number;    // HTTP status code
  details?: unknown; // Additional context (e.g. Zod errors)
}
```

```typescript
import { getUserService } from "@/features/users";
import type { ApiError } from "@/types";

async function fetchUserData(id: string) {
  try {
    const user = await getUserService().getUserById(id);
    return { data: user, error: null };
  } catch (err) {
    const apiError = err as ApiError;

    switch (apiError.status) {
      case 401:
        return { data: null, error: "Session expired. Please sign in." };
      case 403:
        return { data: null, error: "You do not have permission." };
      case 404:
        return { data: null, error: "User not found." };
      case 422:
        return {
          data: null,
          error: `Invalid data: ${JSON.stringify(apiError.details)}`,
        };
      default:
        return { data: null, error: apiError.message };
    }
  }
}
```
