BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[users] ADD [headline] NVARCHAR(120),
[avatar_version] INT NOT NULL CONSTRAINT [users_avatar_version_df] DEFAULT 0,
[banner_version] INT NOT NULL CONSTRAINT [users_banner_version_df] DEFAULT 0;

-- CreateTable
CREATE TABLE [dbo].[user_images] (
    [user_id] UNIQUEIDENTIFIER NOT NULL,
    [kind] NVARCHAR(8) NOT NULL,
    [content_type] NVARCHAR(32) NOT NULL,
    [data] VARBINARY(max) NOT NULL,
    [updated_at] DATETIME2 NOT NULL CONSTRAINT [user_images_updated_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [user_images_pkey] PRIMARY KEY CLUSTERED ([user_id],[kind])
);

-- AddForeignKey
ALTER TABLE [dbo].[user_images] ADD CONSTRAINT [user_images_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
