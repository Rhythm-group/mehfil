
/**
 * Standardized API Response Utilities
 *
 * Use these across API routes and Server Actions for consistent error
 * handling and status codes.
 */

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  statusCode?: number;
}

export function successResponse<T>(data: T, statusCode = 200): ApiResponse<T> {
  return {
    success: true,
    data,
    statusCode,
  };
}

export function errorResponse(message: string, statusCode = 400): ApiResponse<never> {
  return {
    success: false,
    error: message,
    statusCode,
  };
}
