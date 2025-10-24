-- CreateTable
CREATE TABLE `User` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `wallet` VARCHAR(191) NOT NULL,
    `tgId` BIGINT NULL,
    `username` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `User_wallet_key`(`wallet`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Match` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `mode` VARCHAR(191) NOT NULL,
    `stake` DECIMAL(18, 8) NOT NULL,
    `feeBps` INTEGER NOT NULL,
    `status` VARCHAR(191) NOT NULL,
    `escrowAddr` VARCHAR(191) NULL,
    `playersJson` JSON NOT NULL,
    `winnerWallet` VARCHAR(191) NULL,
    `seedCommitP1` VARCHAR(191) NULL,
    `seedCommitP2` VARCHAR(191) NULL,
    `serverCommit` VARCHAR(191) NULL,
    `seedRevealP1` VARCHAR(191) NULL,
    `seedRevealP2` VARCHAR(191) NULL,
    `serverSalt` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MatchMove` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `matchId` BIGINT NOT NULL,
    `playerWallet` VARCHAR(191) NOT NULL,
    `moveJson` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `MatchMove` ADD CONSTRAINT `MatchMove_matchId_fkey` FOREIGN KEY (`matchId`) REFERENCES `Match`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
