"use client";
import "./globals.css";
import { themeScript } from "@/lib/theme";
import PageState from "@/components/ui/page-state";
import { btn } from "@/components/ui/kit";
export default function GlobalError({ retry }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <PageState
          code="Error"
          title="The application could not load"
          action={
            <button className={btn("primary")} onClick={retry}>
              Try again
            </button>
          }
        >
          <p>
            Please try again. If this keeps happening, ask your shop
            administrator for assistance.
          </p>
        </PageState>
      </body>
    </html>
  );
}
