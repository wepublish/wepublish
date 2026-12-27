-- CreateTable
CREATE TABLE "images.portraits" (
    "imageId" TEXT NOT NULL,

    CONSTRAINT "images.portraits_pkey" PRIMARY KEY ("imageId")
);

-- AddForeignKey
ALTER TABLE "images.portraits" ADD CONSTRAINT "images.portraits_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "images"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The photos people have today
INSERT INTO "images.portraits" ("imageId")
SELECT "userImageID" FROM "users" WHERE "userImageID" IS NOT NULL
UNION
SELECT "guestUserImageID" FROM "comments" WHERE "guestUserImageID" IS NOT NULL;
