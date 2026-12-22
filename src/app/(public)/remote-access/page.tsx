import { redirect } from "next/navigation";

/** Remote access now lives inside the Sathne chat: this address opens the chat with the VTU sign-in card. */
export default function RemoteAccessPage() {
  redirect("/#sathne-remote");
}
