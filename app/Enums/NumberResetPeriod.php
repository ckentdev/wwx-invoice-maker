<?php

namespace App\Enums;

enum NumberResetPeriod: string
{
    case Never = 'never';
    case Yearly = 'yearly';
    case Monthly = 'monthly';
}
