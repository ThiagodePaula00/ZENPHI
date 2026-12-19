import type { Metadata } from "next";

import EmailActionPage from "../../components/EmailActionPage";
import DeletionTokenAction from "../../components/EmailFlows/DeletionTokenAction";

export const metadata: Metadata = {
  title: "Exclusão de conta",
  robots: { index: false, follow: false },
};

export default function ConfirmDeletionPage() {
  return (
    <EmailActionPage title="Exclusão de conta" caption="Confirmação por e-mail">
      <DeletionTokenAction />
    </EmailActionPage>
  );
}
