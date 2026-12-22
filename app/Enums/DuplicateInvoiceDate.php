<?php

namespace App\Enums;

enum DuplicateInvoiceDate: string
{
    case Today = 'today';
    case Original = 'original';
}
