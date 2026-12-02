BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[questions] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [type] NVARCHAR(16) NOT NULL,
    [statement_md] NVARCHAR(max) NOT NULL,
    [explanation_md] NVARCHAR(max) NOT NULL CONSTRAINT [questions_explanation_md_df] DEFAULT '',
    [answer_md] NVARCHAR(max),
    [preview] NVARCHAR(200) NOT NULL,
    [search_text] NVARCHAR(max) NOT NULL,
    [statement_hash] NVARCHAR(64) NOT NULL,
    [difficulty] NVARCHAR(8) NOT NULL CONSTRAINT [questions_difficulty_df] DEFAULT 'medium',
    [weight] INT NOT NULL CONSTRAINT [questions_weight_df] DEFAULT 1,
    [source] NVARCHAR(200),
    [year] SMALLINT,
    [version] INT NOT NULL CONSTRAINT [questions_version_df] DEFAULT 1,
    [topic_id] UNIQUEIDENTIFIER,
    [note_id] UNIQUEIDENTIFIER,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [questions_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    [deleted_at] DATETIME2,
    CONSTRAINT [questions_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[question_options] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [question_id] UNIQUEIDENTIFIER NOT NULL,
    [position] INT NOT NULL,
    [text_md] NVARCHAR(4000) NOT NULL,
    [is_correct] BIT NOT NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [question_options_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [deleted_at] DATETIME2,
    CONSTRAINT [question_options_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[question_tags] (
    [question_id] UNIQUEIDENTIFIER NOT NULL,
    [tag_id] UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT [question_tags_pkey] PRIMARY KEY CLUSTERED ([question_id],[tag_id])
);

-- CreateTable
CREATE TABLE [dbo].[question_attempts] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [question_id] UNIQUEIDENTIFIER NOT NULL,
    [source] NVARCHAR(16) NOT NULL CONSTRAINT [question_attempts_source_df] DEFAULT 'practice',
    [question_version] INT NOT NULL,
    [selected_option_ids] NVARCHAR(1000),
    [text_answer] NVARCHAR(max),
    [is_correct] BIT NOT NULL,
    [response_ms] INT,
    [answered_at] DATETIME2 NOT NULL CONSTRAINT [question_attempts_answered_at_df] DEFAULT CURRENT_TIMESTAMP,
    [study_day] DATE NOT NULL,
    CONSTRAINT [question_attempts_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [questions_deleted_at_created_at_idx] ON [dbo].[questions]([deleted_at], [created_at]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [questions_topic_id_idx] ON [dbo].[questions]([topic_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [questions_note_id_idx] ON [dbo].[questions]([note_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [questions_statement_hash_idx] ON [dbo].[questions]([statement_hash]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [question_options_question_id_idx] ON [dbo].[question_options]([question_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [question_tags_tag_id_idx] ON [dbo].[question_tags]([tag_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [question_attempts_question_id_answered_at_idx] ON [dbo].[question_attempts]([question_id], [answered_at]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [question_attempts_answered_at_idx] ON [dbo].[question_attempts]([answered_at]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [question_attempts_study_day_idx] ON [dbo].[question_attempts]([study_day]);

-- AddForeignKey
ALTER TABLE [dbo].[questions] ADD CONSTRAINT [questions_topic_id_fkey] FOREIGN KEY ([topic_id]) REFERENCES [dbo].[topics]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[questions] ADD CONSTRAINT [questions_note_id_fkey] FOREIGN KEY ([note_id]) REFERENCES [dbo].[notes]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[question_options] ADD CONSTRAINT [question_options_question_id_fkey] FOREIGN KEY ([question_id]) REFERENCES [dbo].[questions]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[question_tags] ADD CONSTRAINT [question_tags_question_id_fkey] FOREIGN KEY ([question_id]) REFERENCES [dbo].[questions]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[question_tags] ADD CONSTRAINT [question_tags_tag_id_fkey] FOREIGN KEY ([tag_id]) REFERENCES [dbo].[tags]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[question_attempts] ADD CONSTRAINT [question_attempts_question_id_fkey] FOREIGN KEY ([question_id]) REFERENCES [dbo].[questions]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

