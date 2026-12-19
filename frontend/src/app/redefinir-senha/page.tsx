import type { Metadata } from "next";

import EmailActionPage from "../../components/EmailActionPage";
import ResetPasswordForm from "../../components/EmailFlows/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Redefinir senha",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <EmailActionPage title="Redefinir senha" caption="Nova senha">
      <ResetPasswordForm />
    </EmailActionPage>
  );
}
