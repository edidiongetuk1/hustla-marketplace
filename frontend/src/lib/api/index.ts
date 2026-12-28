import { liveApi } from "./live";
import { IS_MOCK } from "./http";
import { mockApi } from "@/lib/mock";
import type { HustlaApi } from "@/lib/types";

export const api: HustlaApi = IS_MOCK ? mockApi : liveApi;

export { ApiError, errorMessage, isApiError } from "./error";
export { API_BASE, DEMO_TOOLS, IS_MOCK, TOKEN_KEY, getAuthToken, onUnauthorized, setAuthToken } from "./http";
export { resetDb } from "@/lib/mock/db";
