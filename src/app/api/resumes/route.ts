import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import { MAX_RESUME_FILE_SIZE_BYTES } from "@/lib/resume-parser";
import { listUserResumes, uploadAndCreateResume } from "@/lib/resumes";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const GET = withErrorHandler(async () => {
  await connection();

  const session = await requireSession();
  const resumes = await listUserResumes(session.user.id);

  return NextResponse.json(
    { resumes },
    {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS,
    },
  );
});

export const POST = withErrorHandler(async (request) => {
  await connection();

  const session = await requireSession();

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    throw new BadRequestError("Request body must be multipart/form-data");
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    throw new BadRequestError("A PDF or DOCX file is required under field 'file'");
  }

  if (fileEntry.size > MAX_RESUME_FILE_SIZE_BYTES) {
    throw new BadRequestError("Resume file exceeds the 4 MB maximum upload size.");
  }

  const rawLabel = formData.get("label");
  const label = typeof rawLabel === "string" ? rawLabel : null;

  const rawSetAsDefault = formData.get("setAsDefault");
  const setAsDefault =
    typeof rawSetAsDefault === "string" &&
    (rawSetAsDefault.toLowerCase() === "true" || rawSetAsDefault === "1");

  const arrayBuffer = await fileEntry.arrayBuffer();
  const fileBuffer = Buffer.from(arrayBuffer);

  const resume = await uploadAndCreateResume({
    sessionUserId: session.user.id,
    fileBuffer,
    fileName: fileEntry.name || "resume.pdf",
    mimeType: fileEntry.type || "",
    label,
    setAsDefault,
  });

  return NextResponse.json(
    { resume },
    {
      status: 201,
      headers: PRIVATE_NO_STORE_HEADERS,
    },
  );
});
