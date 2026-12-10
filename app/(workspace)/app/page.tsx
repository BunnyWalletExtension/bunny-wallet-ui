import type { Metadata } from "next";
import { Website } from "../../../components/website";

export const metadata: Metadata = {
  title: "Portfolio Overview | BunnyWallet",
};

export default function Dashboard() {
  return <Website />;
}
