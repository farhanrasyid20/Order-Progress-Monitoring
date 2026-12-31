<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class IssueHistory extends Model {
    protected $table = 'issue_history';
    public $timestamps = false;
    protected $guarded = [];
    protected function casts(): array { return ['occurred_at' => 'datetime']; }
}
