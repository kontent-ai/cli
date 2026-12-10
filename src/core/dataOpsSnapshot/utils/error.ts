// Trimmed copy of data-ops' src/utils/error.ts: what the snapshot code uses, with axios' isAxiosError
// replaced by the same check here (axios isn't a CLI dependency). simplifyErrors, which exits the
// process, is left out.
import { SharedModels } from "@kontent-ai/management-sdk";

export const throwError = (msg: string) => {
  throw new Error(msg);
};

export const skipKontentErrors = (errorCodesToSkip: ReadonlyArray<number>) =>
  handleKontentErrors(() => undefined, errorCodesToSkip);

export const handleKontentErrors =
  <T>(
    handler: (error: SharedModels.ContentManagementBaseKontentError) => T,
    specificErrorCodes: ReadonlyArray<number> | null = null,
  ) =>
  (error: unknown) => {
    if (
      error instanceof SharedModels.ContentManagementBaseKontentError &&
      (specificErrorCodes === null || specificErrorCodes.includes(error.errorCode))
    ) {
      return handler({ ...error, originalError: simplifyAxiosErrors(error.originalError) });
    }

    throw simplifyAxiosErrors(error);
  };

export const simplifyAxiosErrors = (error: unknown): unknown =>
  isAxiosError(error)
    ? {
        status: error.response?.status,
        url: error.config?.url,
        method: error.config?.method,
        responseBody: error.response?.config.data as unknown,
        requestBody: error.config?.data as unknown,
        requestHeaders: error.config?.headers.normalize(true).toJSON(),
        code: error.code,
      }
    : error;

type AxiosErrorShape = Readonly<{
  response?: Readonly<{ status?: number; config: Readonly<{ data?: unknown }> }>;
  config?: Readonly<{
    url?: string;
    method?: string;
    data?: unknown;
    headers: Readonly<{ normalize: (format: boolean) => Readonly<{ toJSON: () => unknown }> }>;
  }>;
  code?: string;
}>;

const isAxiosError = (error: unknown): error is AxiosErrorShape =>
  typeof error === "object" &&
  error !== null &&
  "isAxiosError" in error &&
  error.isAxiosError === true;
