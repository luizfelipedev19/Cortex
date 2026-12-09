BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[ai_settings] (
    [user_id] UNIQUEIDENTIFIER NOT NULL,
    [provider] NVARCHAR(32) NOT NULL,
    [protocol] NVARCHAR(12) NOT NULL,
    [base_url] NVARCHAR(300) NOT NULL,
    [model] NVARCHAR(120) NOT NULL,
    [key_enc] NVARCHAR(1000) NOT NULL,
    [updated_at] DATETIME2 NOT NULL CONSTRAINT [ai_settings_updated_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [ai_settings_pkey] PRIMARY KEY CLUSTERED ([user_id])
);

-- AddForeignKey
ALTER TABLE [dbo].[ai_settings] ADD CONSTRAINT [ai_settings_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
