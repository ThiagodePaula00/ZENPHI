import type { Metadata } from "next";

import EmailActionPage from "../../components/EmailActionPage";
import VerifyEmailAction from "../../components/EmailFlows/VerifyEmailAction";

export const metadata: Metadata = {
  title: "Verificar e-mail",
  robots: { index: false, follow: false },
};

export default function VerifyEmailPage() {
  return (
    <EmailActionPage title="Verificar e-mail" caption="Confirmação de endereço">
      <VerifyEmailAction />
    </EmailActionPage>
  );
}
