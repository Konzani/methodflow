import type { Metadata } from "next";
import { Header, Footer } from "@/components/Chrome";
import Link from "next/link";

export const metadata: Metadata = { 
  title: "Privacy Policy",
  description: "How MethodFlow AI collects, uses and protects your data, including methodology text, cloud diagrams and account information.",
  alternates: { canonical: "/privacy" } 
};

export default function Privacy() {
  return (
    <>
      <Header />
      <main className="wrap page" style={{ maxWidth: 800 }}>
        <h1>Privacy Policy</h1>
        <p>Last updated: {new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>

        <h2 style={{ fontSize: 22, margin: "28px 0 8px" }}>1. Overview</h2>
        <p>MethodFlow AI ("we", "us", or "our") is committed to protecting your privacy. This policy explains how we collect, use, and safeguard your information when you use MethodFlow AI.</p>

        <h2 style={{ fontSize: 22, margin: "28px 0 8px" }}>2. Information We Collect</h2>
        <ul style={{ color: "var(--graphite)", lineHeight: 1.6, paddingLeft: 20 }}>
          <li style={{ marginBottom: 8 }}><strong>Account Information:</strong> If you create an account, we collect your email address to manage your login and account security.</li>
          <li style={{ marginBottom: 8 }}><strong>User Content:</strong> We store the flowchart diagrams you explicitly save to your cloud dashboard.</li>
          <li style={{ marginBottom: 8 }}><strong>Automated Data:</strong> We collect anonymized, aggregate usage data to understand how our service is used and to improve performance.</li>
        </ul>

        <h2 style={{ fontSize: 22, margin: "28px 0 8px" }}>3. How We Use Your Information</h2>
        <ul style={{ color: "var(--graphite)", lineHeight: 1.6, paddingLeft: 20 }}>
          <li style={{ marginBottom: 8 }}>To provide, maintain, and secure our services.</li>
          <li style={{ marginBottom: 8 }}>To process your prompts and generate flowchart diagrams. Prompts and uploaded documents are processed securely by the MethodFlow AI service and are <strong>never used to train AI models</strong>.</li>
          <li style={{ marginBottom: 8 }}>To communicate with you regarding support or account updates.</li>
        </ul>

        <h2 style={{ fontSize: 22, margin: "28px 0 8px" }}>4. Service Providers</h2>
        <p>We do not sell your personal data. We use service providers for hosting, authentication, payments and the processing infrastructure behind MethodFlow AI. They are bound by data-processing agreements and only access the data necessary to perform their specific functions.</p>

        <h2 style={{ fontSize: 22, margin: "28px 0 8px" }}>5. Data Retention & Deletion</h2>
        <p>You have full control over your data. You can delete individual cloud diagrams at any time from your dashboard. Additionally, you can permanently delete your account and all associated data directly from the <strong>Danger Zone</strong> in your dashboard settings. Once deleted, this data cannot be recovered. Shared links are stored temporarily and are subject to automatic expiration.</p>

        <h2 style={{ fontSize: 22, margin: "28px 0 8px" }}>6. Scenario simulations</h2>
        <p>If you run a scenario stress-test, MethodFlow sends the methodology brief and scenario prompt to our MiroFish simulation service, which uses DeepSeek for language generation and Zep Cloud for graph memory. Job status and the generated report are stored in Supabase for up to 7 days and are visible only to your signed-in account. Do not submit personal or confidential data that you are not permitted to share with these processors.</p>

        <h2 style={{ fontSize: 22, margin: "28px 0 8px" }}>7. Cookies</h2>
        <p>We use strictly necessary cookies to keep you logged in and secure your session. We may also use privacy-friendly analytics cookies to measure site traffic. We do not use third-party advertising or tracking cookies.</p>

        <h2 style={{ fontSize: 22, margin: "28px 0 8px" }}>8. Contact Us</h2>
        <p>
          If you have any questions about this Privacy Policy, your data, or wish to request manual data deletion, please reach out via our <Link href="/contact" style={{ fontWeight: 600, color: "var(--accent)" }}>Contact Form</Link>. 
          You may also email us directly at <a href="mailto:methodflow@geodesia.online" style={{ fontWeight: 600, color: "var(--accent)" }}>methodflow@geodesia.online</a>.
        </p>
      </main>
      <Footer />
    </>
  );
}