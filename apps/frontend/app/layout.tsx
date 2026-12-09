import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "EduSphere | Learning workspace", description: "Learn, teach and grow." };
export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
