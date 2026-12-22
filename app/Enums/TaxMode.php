<?php

namespace App\Enums;

enum TaxMode: string
{
    case Exclusive = 'exclusive';
    case Inclusive = 'inclusive';
}
