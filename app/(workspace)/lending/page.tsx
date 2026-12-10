import type { Metadata } from "next";
import { LendingPage } from "../../../components/lending-page";
import "./lending.css";

export const metadata: Metadata = {
  title: "USDC Lending | BunnyWallet",
  description: "Compare live Jupiter and Kamino rates and route idle USDC on Solana.",
};

export default function Lending() {
  return <LendingPage />;
}
