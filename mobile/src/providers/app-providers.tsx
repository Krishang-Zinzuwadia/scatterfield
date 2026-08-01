import { AuthProvider } from "@/auth/auth-provider";
import { QueryProvider } from "@/providers/query-provider";
import { CanvasDataProvider } from "@/state/canvas-data-provider";
import { TransferProvider } from "@/state/transfer-provider";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <AuthProvider>
        <CanvasDataProvider>
          <TransferProvider>{children}</TransferProvider>
        </CanvasDataProvider>
      </AuthProvider>
    </QueryProvider>
  );
}

