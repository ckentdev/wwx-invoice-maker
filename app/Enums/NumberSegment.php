<?php

namespace App\Enums;

enum NumberSegment: string
{
    case None = 'none';
    case Year = 'year';
    case YearMonth = 'year_month';
}
