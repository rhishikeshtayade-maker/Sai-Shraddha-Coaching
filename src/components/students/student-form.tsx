"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  studentFormSchema,
  type StudentFormInput,
} from "@/lib/validations/student";
import {
  createStudentAction,
  updateStudentAction,
} from "@/lib/actions/students";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

interface StudentFormProps {
  mode: "create" | "edit";
  studentId?: string;
  defaultValues?: Partial<StudentFormInput>;
}

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "archived", label: "Archived" },
];

export function StudentForm({
  mode,
  studentId,
  defaultValues,
}: StudentFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StudentFormInput>({
    resolver: zodResolver(studentFormSchema),
    defaultValues: {
      fullName: defaultValues?.fullName ?? "",
      classGrade: defaultValues?.classGrade ?? "",
      school: defaultValues?.school ?? "",
      studentPhone: defaultValues?.studentPhone ?? "",
      parentName: defaultValues?.parentName ?? "",
      parentPhone: defaultValues?.parentPhone ?? "",
      parentEmail: defaultValues?.parentEmail ?? "",
      address: defaultValues?.address ?? "",
      admissionDate: defaultValues?.admissionDate ?? todayIso,
      photoUrl: defaultValues?.photoUrl ?? "",
      notes: defaultValues?.notes ?? "",
      status: defaultValues?.status ?? "active",
    },
  });

  async function onSubmit(values: StudentFormInput) {
    setServerError(null);

    if (mode === "create") {
      const result = await createStudentAction(values);
      if (!result.success) {
        setServerError(result.error ?? "Failed to add student.");
        return;
      }
      router.push(`/students/${result.data?.studentId ?? ""}`);
      router.refresh();
    } else if (studentId) {
      const result = await updateStudentAction(studentId, values);
      if (!result.success) {
        setServerError(result.error ?? "Failed to update student.");
        return;
      }
      router.push(`/students/${studentId}`);
      router.refresh();
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">
          Student Details
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Full Name"
            placeholder="e.g. Aarav Kulkarni"
            required
            error={errors.fullName?.message}
            {...register("fullName")}
          />

          <Input
            label="Class / Grade"
            placeholder="e.g. Class 10, JEE Foundation"
            required
            error={errors.classGrade?.message}
            {...register("classGrade")}
          />

          <Input
            label="School"
            placeholder="e.g. Fergusson Junior College"
            error={errors.school?.message}
            {...register("school")}
          />

          <Input
            label="Student Phone"
            type="tel"
            placeholder="+91 98765 00000"
            error={errors.studentPhone?.message}
            {...register("studentPhone")}
          />

          <Input
            label="Admission Date"
            type="date"
            required
            error={errors.admissionDate?.message}
            {...register("admissionDate")}
          />

          <Select
            label="Status"
            options={
              mode === "create"
                ? STATUS_OPTIONS.filter((o) => o.value !== "archived")
                : STATUS_OPTIONS
            }
            error={errors.status?.message}
            {...register("status")}
          />

          <div className="sm:col-span-2">
            <Input
              label="Profile Photo URL"
              type="url"
              placeholder="https://example.com/photo.jpg"
              hint="Optional direct image URL."
              error={errors.photoUrl?.message}
              {...register("photoUrl")}
            />
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">
          Parent / Guardian Contact
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Parent / Guardian Name"
            placeholder="e.g. Sunita Kulkarni"
            required
            error={errors.parentName?.message}
            {...register("parentName")}
          />

          <Input
            label="Parent Phone"
            type="tel"
            placeholder="+91 98765 43210"
            required
            hint="Used for attendance alerts and fee reminders."
            error={errors.parentPhone?.message}
            {...register("parentPhone")}
          />

          <div className="sm:col-span-2">
            <Input
              label="Parent Email"
              type="email"
              placeholder="parent@example.com"
              error={errors.parentEmail?.message}
              {...register("parentEmail")}
            />
          </div>

          <div className="sm:col-span-2">
            <Textarea
              label="Residential Address"
              placeholder="Flat / house number, street, locality"
              rows={2}
              error={errors.address?.message}
              {...register("address")}
            />
          </div>

          <div className="sm:col-span-2">
            <Textarea
              label="Tutor Notes"
              placeholder="Learning goals, scholarship notes, or special instructions"
              rows={2}
              error={errors.notes?.message}
              {...register("notes")}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2 border-t border-border">
        <Link
          href={studentId ? `/students/${studentId}` : "/students"}
          className="h-10 px-4 inline-flex items-center justify-center rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
        >
          Cancel
        </Link>
        <Button type="submit" isLoading={isSubmitting}>
          {mode === "create" ? "Add Student" : "Save Changes"}
        </Button>
      </div>
    </form>
  );
}
