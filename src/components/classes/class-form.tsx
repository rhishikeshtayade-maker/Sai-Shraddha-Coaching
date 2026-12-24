"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CLASS_PRESETS,
  EDUCATION_BOARD_OPTIONS,
  classFormSchema,
  type ClassFormInput,
} from "@/lib/validations/class";
import { createClassAction, updateClassAction } from "@/lib/actions/classes";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

interface ClassFormProps {
  mode: "create" | "edit";
  classId?: string;
  defaultAcademicYear: string;
  defaultValues?: Partial<ClassFormInput>;
}

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

export function ClassForm({
  mode,
  classId,
  defaultAcademicYear,
  defaultValues,
}: ClassFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    setValue,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClassFormInput>({
    resolver: zodResolver(classFormSchema),
    defaultValues: {
      name: defaultValues?.name ?? "",
      board: defaultValues?.board ?? undefined,
      academicYear: defaultValues?.academicYear ?? defaultAcademicYear,
      status: defaultValues?.status ?? "active",
    },
  });

  const currentName = watch("name");

  async function onSubmit(values: ClassFormInput) {
    setServerError(null);

    if (mode === "create") {
      const result = await createClassAction(values);
      if (!result.success) {
        setServerError(result.error ?? "Failed to create class.");
        return;
      }
      router.push(`/admin/classes/${result.data?.classId ?? ""}`);
      router.refresh();
    } else if (classId) {
      const result = await updateClassAction(classId, values);
      if (!result.success) {
        setServerError(result.error ?? "Failed to update class.");
        return;
      }
      router.push(`/admin/classes/${classId}`);
      router.refresh();
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <div className="space-y-2">
        <span className="block text-xs font-medium text-foreground-muted">
          Quick Presets (Class 1–12)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {CLASS_PRESETS.map((preset) => {
            const active = currentName.trim() === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() =>
                  setValue("name", preset, { shouldValidate: true })
                }
                className={`h-7 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                  active
                    ? "bg-forest text-white border-forest"
                    : "bg-surface text-foreground-secondary border-border-strong hover:bg-surface-muted"
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Class Name"
          placeholder="e.g. Class 8, Class 10, JEE Foundation"
          required
          error={errors.name?.message}
          {...register("name")}
        />

        <Select
          label="Education Board"
          required
          options={[
            { value: "", label: "Select Education Board" },
            ...EDUCATION_BOARD_OPTIONS,
          ]}
          error={errors.board?.message}
          {...register("board")}
        />

        <Input
          label="Academic Year"
          placeholder="2026-2027"
          required
          error={errors.academicYear?.message}
          {...register("academicYear")}
        />

        {mode === "edit" && (
          <Select
            label="Status"
            options={STATUS_OPTIONS}
            error={errors.status?.message}
            {...register("status")}
          />
        )}
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2 border-t border-border">
        <Link
          href={classId ? `/admin/classes/${classId}` : "/admin/classes"}
          className="h-10 px-4 inline-flex items-center justify-center rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
        >
          Cancel
        </Link>
        <Button type="submit" isLoading={isSubmitting}>
          {mode === "create" ? "Create Class" : "Save Changes"}
        </Button>
      </div>
    </form>
  );
}
