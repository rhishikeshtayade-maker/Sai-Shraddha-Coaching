"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  BATCH_SUBJECTS,
  BATCH_SUBJECT_OPTIONS,
  DAYS_OF_WEEK,
  batchFormSchema,
  type BatchFormInput,
  type BatchSubject,
} from "@/lib/validations/batch";
import { createBatchAction, updateBatchAction } from "@/lib/actions/batches";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import type { DayOfWeek } from "@/types/database";

export interface ClassSelectOption {
  id: string;
  label: string;
  name: string;
}

export interface BatchFormDefaultValues
  extends Omit<Partial<BatchFormInput>, "subjectName"> {
  subjectName?: string;
}

interface BatchFormProps {
  mode: "create" | "edit";
  batchId?: string;
  classOptions?: ClassSelectOption[];
  defaultValues?: BatchFormDefaultValues;
}

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

export function BatchForm({
  mode,
  batchId,
  classOptions = [],
  defaultValues,
}: BatchFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const initialSubject = BATCH_SUBJECTS.includes(
    defaultValues?.subjectName as BatchSubject
  )
    ? (defaultValues?.subjectName as BatchSubject)
    : undefined;
  const legacySubject =
    defaultValues?.subjectName && !initialSubject
      ? defaultValues.subjectName
      : null;

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<BatchFormInput>({
    resolver: zodResolver(batchFormSchema),
    defaultValues: {
      name: defaultValues?.name ?? "",
      classGrade: defaultValues?.classGrade ?? "",
      classId: defaultValues?.classId ?? "",
      subjectName: initialSubject,
      daysOfWeek: defaultValues?.daysOfWeek ?? ["mon", "wed", "fri"],
      startTime: defaultValues?.startTime?.slice(0, 5) ?? "16:00",
      endTime: defaultValues?.endTime?.slice(0, 5) ?? "17:30",
      room: defaultValues?.room ?? "",
      capacity: defaultValues?.capacity ?? "",
      status: defaultValues?.status ?? "active",
    },
  });

  async function onSubmit(values: BatchFormInput) {
    setServerError(null);

    if (mode === "create") {
      const result = await createBatchAction(values);
      if (!result.success) {
        setServerError(result.error ?? "Failed to create batch.");
        return;
      }
      router.push(`/batches/${result.data?.batchId ?? ""}`);
      router.refresh();
    } else if (batchId) {
      const result = await updateBatchAction(batchId, values);
      if (!result.success) {
        setServerError(result.error ?? "Failed to update batch.");
        return;
      }
      router.push(`/batches/${batchId}`);
      router.refresh();
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      {serverError && <Alert variant="error">{serverError}</Alert>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <Input
            label="Batch Name"
            placeholder="e.g. Class 10 Maths — Evening A"
            required
            error={errors.name?.message}
            {...register("name")}
          />
        </div>

        <Input
          label="Class / Grade"
          placeholder="e.g. Class 10"
          required
          error={errors.classGrade?.message}
          {...register("classGrade")}
        />

        <Select
          label="Subject"
          required
          options={[
            { value: "", label: "Select Subject" },
            ...BATCH_SUBJECT_OPTIONS,
          ]}
          hint={
            legacySubject
              ? `Current subject: "${legacySubject}". Choose a standard subject to update.`
              : undefined
          }
          error={errors.subjectName?.message}
          {...register("subjectName")}
        />

        {classOptions.length > 0 && (
          <div className="sm:col-span-2">
            <Select
              label="Academic Class (Optional)"
              options={[
                { value: "", label: "No academic class assigned" },
                ...classOptions.map((c) => ({ value: c.id, label: c.label })),
              ]}
              hint="Assign this batch under an academic class (e.g. Class 4)."
              error={errors.classId?.message}
              {...register("classId")}
            />
          </div>
        )}

        <div className="sm:col-span-2 space-y-1.5">
          <label className="block text-sm font-medium text-foreground">
            Days of Week <span className="text-danger">*</span>
          </label>
          <Controller
            control={control}
            name="daysOfWeek"
            render={({ field }) => (
              <div className="flex flex-wrap gap-2">
                {DAYS_OF_WEEK.map((day) => {
                  const selected = field.value.includes(day.value as DayOfWeek);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        const next = selected
                          ? field.value.filter((d) => d !== day.value)
                          : [...field.value, day.value as DayOfWeek];
                        field.onChange(next);
                      }}
                      className={`h-9 px-3.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        selected
                          ? "bg-forest text-white border-forest"
                          : "bg-surface text-foreground-secondary border-border-strong hover:bg-surface-muted"
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            )}
          />
          {errors.daysOfWeek?.message && (
            <p className="text-xs text-danger" role="alert">
              {errors.daysOfWeek.message}
            </p>
          )}
        </div>

        <Input
          label="Start Time"
          type="time"
          required
          error={errors.startTime?.message}
          {...register("startTime")}
        />

        <Input
          label="End Time"
          type="time"
          required
          error={errors.endTime?.message}
          {...register("endTime")}
        />

        <Input
          label="Room / Classroom"
          placeholder="e.g. Room 201"
          error={errors.room?.message}
          {...register("room")}
        />

        <Input
          label="Student Capacity"
          type="number"
          min={1}
          max={500}
          placeholder="Optional (e.g. 25)"
          hint="Leave blank for unlimited capacity."
          error={errors.capacity?.message}
          {...register("capacity")}
        />

        <Select
          label="Status"
          options={STATUS_OPTIONS}
          error={errors.status?.message}
          {...register("status")}
        />
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2 border-t border-border">
        <Link
          href={batchId ? `/batches/${batchId}` : "/batches"}
          className="h-10 px-4 inline-flex items-center justify-center rounded-lg text-sm font-medium bg-surface border border-border-strong text-foreground hover:bg-surface-muted transition-colors"
        >
          Cancel
        </Link>
        <Button type="submit" isLoading={isSubmitting}>
          {mode === "create" ? "Create Batch" : "Save Changes"}
        </Button>
      </div>
    </form>
  );
}
