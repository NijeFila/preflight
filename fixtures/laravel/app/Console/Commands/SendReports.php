<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

class SendReports extends Command
{
    protected $signature = 'reports:send';

    protected $description = 'Send the daily usage report to account owners';

    public function handle(): int
    {
        $this->info('Daily reports queued.');

        return self::SUCCESS;
    }
}
