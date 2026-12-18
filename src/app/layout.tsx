import "@fontsource-variable/inter";
import "../shell/index.css";
import "./globals.css";

export const metadata = {
  title: "What If — Decision studio",
  description: "Try a different payment date and see if your plans still work.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
