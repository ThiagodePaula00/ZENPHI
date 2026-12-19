import type { Metadata } from "next";

import EmailActionPage from "../../components/EmailActionPage";
import ConfirmEmailChangeAction from "../../components/EmailFlows/ConfirmEmailChangeAction";

export const metadata: Metadata = {
  title: "Confirmar novo e-mail",
  robots: { index: false, follow: false },
};

export default function ConfirmEmailPage() {
  return (
    <EmailActionPage title="Confirmar e-mail" caption="Troca de endereço">
      <ConfirmEmailChangeAction />
    </EmailActionPage>
  );
}
