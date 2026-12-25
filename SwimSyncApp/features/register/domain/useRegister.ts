import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useRef, useState } from "react";
import { router } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import { friendlyAuthError } from "@/lib/authErrors";
import { signUp } from "../dao/register.auth";
import { updateProfilePhone, updateParentAddress } from "../dao/register.repo";

export function useRegister() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [postal, setPostal] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const submitted = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const setSession = useAppStore((s) => s.setSession);

  async function handleRegister() {
    if (submitted.current || !accepted) return;
    setError(null);

    if (!name || !email || !phone || !password || !confirm) {
      setError("Please fill in all required fields.");
      return;
    }

    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (postal.trim() && !/^[0-9]{6}$/.test(postal.trim())) {
      setError("Postal code should be 6 digits.");
      return;
    }

    const canonical = contactNumber(phone);
    if (!canonical) return setError(phoneError);
    submitted.current = true;
    setLoading(true);

    const { data, error: signUpError } = await signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: name.trim(),
          role: "parent",
          privacy_accepted: true,
          join_code: joinCode.trim() || undefined,
        },
      },
    });

    if (signUpError || !data.user) {
      submitted.current = false;
      setLoading(false);
      setError(friendlyAuthError(signUpError));
      return;
    }

    if (!data.session) {
      setLoading(false);
      setEmailSent(true);
      return;
    }

    const { error: phoneFailure } = await updateProfilePhone(data.user.id, canonical);
    if (phoneFailure) {
      setLoading(false);
      setError("Your account was created. Sign in and save your phone and address under Contact Details.");
      return;
    }

    if (address.trim() || postal.trim()) {
      await updateParentAddress(data.user.id, {
        address: address.trim() || null,
        postal_code: postal.trim() || null,
      });
    }

    setLoading(false);

    setSession({
      id: data.user.id,
      email: data.user.email!,
      role: "parent",
      fullName: name.trim(),
    });

    router.replace("/(parent)/home");
  }

  return {
    accepted,
    accept: () => setAccepted(true),
    name,
    setName,
    email,
    setEmail,
    phone,
    setPhone,
    address,
    setAddress,
    postal,
    setPostal,
    joinCode,
    setJoinCode,
    password,
    setPassword,
    confirm,
    setConfirm,
    loading,
    error,
    emailSent,
    accountCreated: submitted.current && !loading,
    handleRegister,
  };
}
