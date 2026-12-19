import { redirect } from "next/navigation";

export default async function LegacyLending({searchParams}:{searchParams:Promise<{network?:string}>}) {
  redirect((await searchParams).network==="mainnet"?"/vault?network=mainnet":"/vault");
}
