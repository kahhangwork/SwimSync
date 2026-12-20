import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import {
  fetchParentAddress,
  fetchProfileContact,
  updateParentAddress,
  updateProfileContact,
} from "../dao/contact.repo";

export function useContactDetails() {
  const [fullName, setFullName] = useState("");
  const [original, remember] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [postal, setPostal] = useState("");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);

  const session = useAppStore((s) => s.session);
  const showToast = useAppStore((s) => s.showToast);

  useFocusEffect(
    useCallback(() => {
      if (!session?.id) return;
      let cancelled = false;
      (async () => {
        const [{ data }, { data: prof }] = await Promise.all([
          fetchParentAddress(session?.id),
          fetchProfileContact(session?.id),
        ]);
        if (cancelled) return;
        setAddress(data?.address ?? "");
        setPostal(data?.postal_code ?? "");
        setFullName(prof?.full_name ?? "");
        setPhone(prof?.phone ?? "");
        remember(prof?.phone ?? null);
        setReady(true);
      })();
      return () => {
        cancelled = true;
      };
    }, [session?.id])
  );

  async function handleSave() {
    if (postal.trim() && !/^[0-9]{6}$/.test(postal.trim())) {
      showToast("Postal code should be 6 digits.", "error");
      return;
    }
    if (!fullName.trim()) {
      showToast("Please enter your name.", "error");
      return;
    }

    const canonical = phone === original ? phone : contactNumber(phone);
    if (phone.trim() && !canonical) return showToast(phoneError,"error");
    setSaving(true);
    const [{ error }, { error: profErr }] = await Promise.all([
      updateParentAddress(session?.id!, {
        address: address.trim() || null,
        postal_code: postal.trim() || null,
      }),
      updateProfileContact(session?.id!, {
        full_name: fullName.trim(),
        phone: canonical,
      }),
    ]);
    setSaving(false);

    if (profErr && !error) {
      const reason = profErr.code === "23514" && profErr.message.includes("international phone number")
        ? "Refresh and enter a valid international phone number."
        : "Could not save your profile. Check your details and retry.";
      showToast("Address saved. " + reason, "error");
      return;
    }
    if (error && !profErr) {
      showToast("Profile saved. Could not save your address. Please retry.", "error");
      return;
    }
    if (error || profErr) {
      showToast("Could not save your details. Please try again.", "error");
      return;
    }
    showToast("Your details have been saved.", "success");
    router.back();
  }

  return {
    fullName,
    setFullName,
    phone,
    setPhone,
    address,
    setAddress,
    postal,
    setPostal,
    ready,
    saving,
    handleSave,
  };
}
