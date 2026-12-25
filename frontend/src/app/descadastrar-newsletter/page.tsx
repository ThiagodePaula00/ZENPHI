import type { Metadata } from "next";

import ServicePage from "../../components/ServicePage";
import UnsubscribeNewsletter from "../../components/UnsubscribeNewsletter";

export const metadata: Metadata = {
  title: "Descadastrar da newsletter",
};

export default function UnsubscribeNewsletterPage() {
  return (
    <ServicePage title="Newsletter" caption="Descadastro">
      <UnsubscribeNewsletter />
    </ServicePage>
  );
}
