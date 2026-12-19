import type { Metadata } from "next";

import EmailActionPage from "../../components/EmailActionPage";
import ForgotPasswordForm from "../../components/EmailFlows/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Recuperar senha",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <EmailActionPage title="Recuperar senha" caption="Acesso à conta">
      <ForgotPasswordForm />
    </EmailActionPage>
  );
}
