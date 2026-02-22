export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    message: string;
    statusCode: number;
    details?: unknown;
  };
  timestamp: string;
}

export type ApiResponseType<T> = ApiSuccessResponse<T> | ApiErrorResponse;
