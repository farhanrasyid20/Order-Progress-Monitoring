<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class Requirement extends Model {
    protected $guarded = [];
    protected function casts(): array { return ['continued' => 'boolean']; }
}
