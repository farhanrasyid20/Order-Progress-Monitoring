<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class ProcessHistory extends Model {
    protected $table = 'process_history';
    public $timestamps = false;
    protected $guarded = [];
    protected function casts(): array { return ['occurred_at' => 'datetime']; }
}
