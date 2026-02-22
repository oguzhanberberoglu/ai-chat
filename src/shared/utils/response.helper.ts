export class ApiResponse {
  static success<T>(data: T) {
    return {
      success: true as const,
      data,
      timestamp: new Date().toISOString(),
    };
  }

  static error(message: string, statusCode: number, details?: unknown) {
    const errorObj: { message: string; statusCode: number; details?: unknown } = {
      message,
      statusCode,
    };
    if (details !== undefined) {
      errorObj.details = details;
    }
    return {
      success: false as const,
      error: errorObj,
      timestamp: new Date().toISOString(),
    };
  }
}
