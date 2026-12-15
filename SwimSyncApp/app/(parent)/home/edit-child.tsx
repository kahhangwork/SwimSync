import React from "react";
import { ScrollView, SafeAreaView } from "react-native";
import { useEditChild } from "@/features/edit-child/domain/useEditChild";
import { LoadingView } from "@/features/edit-child/ui/LoadingView";
import { LoadErrorView } from "@/features/edit-child/ui/LoadErrorView";
import { Header } from "@/features/edit-child/ui/Header";
import { EditForm } from "@/features/edit-child/ui/EditForm";

export default function EditChildScreen() {
  const {
    name,
    setName,
    dob,
    setDob,
    gender,
    setGender,
    notes,
    setNotes,
    loading,
    loadError,
    ready,
    handleSave,
  } = useEditChild();

  if (!ready) {
    return <LoadingView />;
  }

  if (loadError) {
    return <LoadErrorView />;
  }

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <Header />

      <ScrollView
        contentContainerClassName="px-5 pb-10"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <EditForm name={name} setName={setName} dob={dob} setDob={setDob} gender={gender} setGender={setGender} notes={notes} setNotes={setNotes} loading={loading} handleSave={handleSave} />
      </ScrollView>
    </SafeAreaView>
  );
}
