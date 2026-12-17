import type { Metadata } from "next";

import AccountContent from "../../../components/AccountContent";

export const metadata: Metadata = {
  title: "Minha conta",
};

export default function AccountPage() {
  return <AccountContent />;
}
