"use client";

import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAudioStore } from "../../_lib/useAudioStore";
import { AudioDropzone } from "./audio-dropzone";

const audioSchema = z.object({
  audio: z.file("Audio file is required"),
  title: z.string().min(1, "Title is required"),
  artist: z.string().min(1, "Artist name is required"),
});

type AudioType = z.input<typeof audioSchema>;

export const AudioUploadCard = () => {
  const uploadAudio = useAudioStore((s) => s.uploadAudio);

  const form = useForm({
    defaultValues: {
      audio: undefined as unknown as File,
      title: "Bye Bye Bye",
      artist: "NSYNC",
    } as AudioType,
    validators: {
      onSubmit: audioSchema,
    },
    onSubmit: async ({ value }) => {
      uploadAudio(value);
    },
  });

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Upload a song</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          id="audio-form"
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
        >
          <FieldGroup>
            <form.Field
              name="title"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>Title</FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      placeholder="Eg. Forever"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      autoComplete="off"
                    />
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                );
              }}
            />
            <form.Field
              name="artist"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>Artist</FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      placeholder="Eg. Justin Bieber"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      autoComplete="off"
                    />
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                );
              }}
            />

            <form.Field
              name="audio"
              children={(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <AudioDropzone
                      onDrop={({ audio }) => {
                        field.handleChange(audio);
                      }}
                      onRemove={() => {
                        field.clearValues();
                      }}
                    />
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                );
              }}
            />
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter>
        <Field>
          <Button type="submit" form="audio-form">
            Save
          </Button>
        </Field>
      </CardFooter>
    </Card>
  );
};
